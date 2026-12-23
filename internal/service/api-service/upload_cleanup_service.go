package service

import (
	"regexp"
	"rotion/internal/repository/entity"
	"rotion/internal/service"
	"sort"
	"time"
)

// 본문에서 첨부 파일 참조를 찾는다. 블록을 다른 페이지로 복사하면 그 페이지에서도 같은 URL 을 쓰므로 모든 문서를 검사한다.
var fileRefPattern = regexp.MustCompile(`/api/files/([0-9a-fA-F-]{36})`)

// ListUnusedUploads 는 어느 문서 본문에서도 참조하지 않는 첨부 파일 목록을 돌려준다 (관리자 전용).
func (a *APIService) ListUnusedUploads(p service.Principal) (service.UnusedUploadReport, error) {
	if !p.IsAdmin {
		return service.UnusedUploadReport{}, service.ErrForbidden
	}
	items, err := a.findUnusedUploads(time.Now())
	if err != nil {
		return service.UnusedUploadReport{}, err
	}

	names := map[string]string{}
	for _, w := range a.ListWorkspaces(p) {
		names[w.ID] = w.Name
	}
	report := service.UnusedUploadReport{GraceHours: a.Config.OrphanGraceHours, Items: make([]service.UnusedUpload, 0, len(items))}
	for _, it := range items {
		it.WorkspaceName = names[it.workspaceID]
		report.Items = append(report.Items, it.UnusedUpload)
		report.TotalSize += it.Size
	}
	report.TotalCount = len(report.Items)
	sort.Slice(report.Items, func(i, j int) bool { return report.Items[i].CreatedAt.Before(report.Items[j].CreatedAt) })
	return report, nil
}

// CleanupUploads 는 ids 중 지금도 미사용인 첨부 파일만 삭제한다 (목록 조회 후 다시 쓰이게 된 파일은 건너뜀).
func (a *APIService) CleanupUploads(p service.Principal, ids []string) (int, int64, error) {
	if !p.IsAdmin {
		return 0, 0, service.ErrForbidden
	}
	if len(ids) == 0 {
		return 0, 0, service.ErrInvalidInput
	}
	unused, err := a.findUnusedUploads(time.Now())
	if err != nil {
		return 0, 0, err
	}
	requested := make(map[string]bool, len(ids))
	for _, id := range ids {
		requested[id] = true
	}
	target := map[string]bool{}
	for _, it := range unused {
		if requested[it.ID] {
			target[it.ID] = true
		}
	}
	if len(target) == 0 {
		return 0, 0, nil
	}

	var removed []string
	var size int64
	err = a.Dao.WriteUploads(func(uploads map[string]*entity.Upload) (bool, error) {
		for id := range target {
			if u, ok := uploads[id]; ok {
				removed = append(removed, id)
				size += u.Size
				delete(uploads, id)
			}
		}
		return len(removed) > 0, nil
	})
	if err != nil {
		return 0, 0, err
	}
	for _, id := range removed {
		a.removeUploadFile(id)
	}
	return len(removed), size, nil
}

type unusedUpload struct {
	service.UnusedUpload
	workspaceID string
}

// findUnusedUploads 는 정리 대상 첨부 파일을 찾는다.
//   - 어느 문서(휴지통 포함) 본문에서도 참조하지 않고
//   - 업로드한 지, 그리고 소속 문서를 마지막으로 수정한 지 유예 시간이 지난 파일
//
// 유예 시간은 저장 전(자동 저장 대기 중)인 업로드와, 블록을 지운 직후 되돌리기로 살릴 수 있는 파일을 보호한다.
func (a *APIService) findUnusedUploads(now time.Time) ([]unusedUpload, error) {
	type docInfo struct {
		title, workspaceID string
		updatedAt          time.Time
	}
	docs := map[string]docInfo{}
	a.Dao.ReadDocuments(func(m map[string]*entity.Document) {
		for id, d := range m {
			docs[id] = docInfo{title: d.Title, workspaceID: d.WorkspaceID, updatedAt: d.UpdatedAt}
		}
	})

	referenced := map[string]bool{}
	for id := range docs {
		content, err := a.Dao.GetContent(id)
		if err != nil {
			return nil, err
		}
		for _, m := range fileRefPattern.FindAllStringSubmatch(content, -1) {
			referenced[m[1]] = true
		}
	}

	cutoff := now.Add(-time.Duration(a.Config.OrphanGraceHours) * time.Hour)
	var result []unusedUpload
	a.Dao.ReadUploads(func(uploads map[string]*entity.Upload) {
		for id, u := range uploads {
			if referenced[id] || u.CreatedAt.After(cutoff) {
				continue
			}
			d, docExists := docs[u.DocumentID]
			if docExists && d.updatedAt.After(cutoff) {
				continue
			}
			result = append(result, unusedUpload{
				UnusedUpload: service.UnusedUpload{Upload: *u, DocumentTitle: d.title, DocumentExists: docExists},
				workspaceID:  d.workspaceID,
			})
		}
	})
	return result, nil
}
