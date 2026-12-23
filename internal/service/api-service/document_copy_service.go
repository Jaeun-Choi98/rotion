package service

import (
	"math"
	"rotion/internal/repository/entity"
	"rotion/internal/service"
	"sort"
	"time"
	"unicode/utf8"

	"github.com/Jaeun-Choi98/modules/logger"
	"github.com/google/uuid"
)

const copySuffix = " (사본)"

// copyPlan 은 복사할 문서 한 개. 원본 id 와 새 문서를 짝지어 둔다.
type copyPlan struct {
	srcID string
	doc   *entity.Document
}

/**
 * CopyDocument 는 문서와 휴지통에 있지 않은 하위 문서 전체를 targetWorkspaceID 의 targetParentID 아래로 복사한다.
 * targetParentID 가 비면 최상위에 둔다. 본문에서 참조하는 첨부 파일도 새 문서 소속으로 복사해
 * 다른 워크스페이스에 붙여넣어도 그 워크스페이스 사용자가 볼 수 있게 한다.
 * 순서: 원본 스냅샷 → 본문/첨부 복사 → 문서 테이블 쓰기. 쓰기에 실패하면 복사한 파일을 지운다.
 */
func (a *APIService) CopyDocument(p service.Principal, docID, targetWorkspaceID, targetParentID string) (entity.Document, error) {
	if targetWorkspaceID == "" {
		return entity.Document{}, service.ErrInvalidInput
	}
	if _, err := a.authorizeDocument(p, docID); err != nil {
		return entity.Document{}, err
	}
	if !a.canAccess(p, targetWorkspaceID) {
		return entity.Document{}, service.ErrNotFound
	}

	plans, err := a.snapshotForCopy(p, docID, targetWorkspaceID, targetParentID)
	if err != nil {
		return entity.Document{}, err
	}

	var newUploads []string
	cleanup := func() {
		for _, pl := range plans {
			if err := a.Dao.DeleteContent(pl.doc.ID); err != nil {
				logger.Warnf("[Service] failed to clean copied content (id: %s): %v", pl.doc.ID, err)
			}
		}
		a.deleteUploadFilesAndRecords(newUploads)
	}

	for _, pl := range plans {
		content, err := a.Dao.GetContent(pl.srcID)
		if err != nil {
			cleanup()
			return entity.Document{}, err
		}
		content, created := a.copyReferencedUploads(p, content, pl.doc.ID)
		newUploads = append(newUploads, created...)
		if content == "" {
			continue
		}
		if err := a.Dao.SaveContent(pl.doc.ID, content); err != nil {
			cleanup()
			return entity.Document{}, err
		}
	}

	err = a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		// 스냅샷 이후 붙여넣을 위치가 사라졌거나 휴지통으로 갔을 수 있으므로 다시 확인한다
		if err := checkPasteTarget(docs, targetWorkspaceID, targetParentID); err != nil {
			return false, err
		}
		// 복사본 맨 위 문서는 붙여넣을 위치의 맨 끝에 놓는다 (하위 문서는 원본 순서 유지)
		plans[0].doc.Order = nextOrder(docs, targetWorkspaceID, targetParentID)
		for _, pl := range plans {
			docs[pl.doc.ID] = pl.doc
		}
		return true, nil
	})
	if err != nil {
		cleanup()
		return entity.Document{}, err
	}
	return *plans[0].doc, nil
}

// snapshotForCopy 는 복사할 문서 트리를 읽어 새 문서 목록을 만든다. 첫 번째 항목이 복사본의 최상위 문서다.
func (a *APIService) snapshotForCopy(p service.Principal, docID, workspaceID, parentID string) ([]copyPlan, error) {
	var plans []copyPlan
	var err error
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		root, ok := docs[docID]
		if !ok {
			err = service.ErrNotFound
			return
		}
		if root.IsArchived {
			err = service.ErrArchivedDocument
			return
		}
		if err = checkPasteTarget(docs, workspaceID, parentID); err != nil {
			return
		}

		children := map[string][]*entity.Document{}
		for _, d := range docs {
			if d.ParentID != "" && !d.IsArchived {
				children[d.ParentID] = append(children[d.ParentID], d)
			}
		}

		now := time.Now()
		newID := map[string]string{}
		add := func(src *entity.Document, newParent string, title string) {
			id := uuid.NewString()
			newID[src.ID] = id
			// 하위 문서 순서(생성순)를 유지하도록 생성 시각을 순서대로 늘린다
			at := now.Add(time.Duration(len(plans)) * time.Microsecond)
			plans = append(plans, copyPlan{srcID: src.ID, doc: &entity.Document{
				ID:          id,
				WorkspaceID: workspaceID,
				CreatedBy:   p.ID,
				Title:       title,
				ParentID:    newParent,
				Width:       src.Width,
				Order:       src.Order,
				Version:     1,
				CreatedAt:   at,
				UpdatedAt:   at,
			}})
		}

		add(root, parentID, copyTitle(root.Title))
		// 붙여넣을 위치가 복사 대상 안쪽이어도 원본 트리만 따라가도록 스냅샷 기준으로 순회한다
		queue := []*entity.Document{root}
		for len(queue) > 0 {
			cur := queue[0]
			queue = queue[1:]
			kids := children[cur.ID]
			sort.Slice(kids, func(i, j int) bool { return siblingLess(kids[i], kids[j]) })
			for _, k := range kids {
				add(k, newID[cur.ID], k.Title)
				queue = append(queue, k)
			}
		}
	})
	return plans, err
}

// checkPasteTarget 은 붙여넣을 부모 문서가 대상 워크스페이스에 있고 휴지통에 있지 않은지 확인한다.
func checkPasteTarget(docs map[string]*entity.Document, workspaceID, parentID string) error {
	if parentID == "" {
		return nil
	}
	parent, ok := docs[parentID]
	if !ok || parent.WorkspaceID != workspaceID {
		return service.ErrNotFound
	}
	if parent.IsArchived {
		return service.ErrArchivedDocument
	}
	return nil
}

// copyReferencedUploads 는 본문이 참조하는 첨부 파일을 newDocID 소속으로 복사하고 URL 을 바꾼 본문을 돌려준다.
// 요청자가 접근할 수 없는 워크스페이스의 첨부 파일은 복사하지 않고 원래 URL 을 그대로 둔다.
func (a *APIService) copyReferencedUploads(p service.Principal, content, newDocID string) (string, []string) {
	if content == "" {
		return content, nil
	}
	refs := map[string]bool{}
	for _, m := range fileRefPattern.FindAllStringSubmatch(content, -1) {
		refs[m[1]] = true
	}
	if len(refs) == 0 {
		return content, nil
	}

	sources := map[string]entity.Upload{}
	a.Dao.ReadUploads(func(uploads map[string]*entity.Upload) {
		for id := range refs {
			if u, ok := uploads[id]; ok {
				sources[id] = *u
			}
		}
	})
	docWorkspace := map[string]string{}
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		for _, u := range sources {
			if d, ok := docs[u.DocumentID]; ok {
				docWorkspace[u.DocumentID] = d.WorkspaceID
			}
		}
	})

	var created []string
	replaced := map[string]string{}
	for id, src := range sources {
		ws, ok := docWorkspace[src.DocumentID]
		if !ok || !a.canAccess(p, ws) {
			continue
		}
		newUp, err := a.copyUpload(p, src, newDocID)
		if err != nil {
			logger.Warnf("[Service] failed to copy upload (id: %s): %v", id, err)
			continue
		}
		created = append(created, newUp.ID)
		replaced[id] = newUp.ID
	}

	content = fileRefPattern.ReplaceAllStringFunc(content, func(s string) string {
		id := fileRefPattern.FindStringSubmatch(s)[1]
		if newID, ok := replaced[id]; ok {
			return "/api/files/" + newID
		}
		return s
	})
	return content, created
}

// copyUpload 는 첨부 파일 하나를 새 id 로 복사해 newDocID 소속으로 등록한다.
func (a *APIService) copyUpload(p service.Principal, src entity.Upload, newDocID string) (entity.Upload, error) {
	f, err := a.Dao.OpenUploadFile(src.ID)
	if err != nil {
		return entity.Upload{}, err
	}
	defer f.Close()

	up := entity.Upload{
		ID:         uuid.NewString(),
		DocumentID: newDocID,
		Name:       src.Name,
		MimeType:   src.MimeType,
		CreatedBy:  p.ID,
		CreatedAt:  time.Now(),
	}
	// 이미 저장된 파일의 복사이므로 크기 제한은 적용하지 않는다
	size, err := a.Dao.SaveUploadFile(up.ID, f, math.MaxInt64-1)
	if err != nil {
		return entity.Upload{}, err
	}
	up.Size = size
	err = a.Dao.WriteUploads(func(uploads map[string]*entity.Upload) (bool, error) {
		uploads[up.ID] = &up
		return true, nil
	})
	if err != nil {
		a.removeUploadFile(up.ID)
		return entity.Upload{}, err
	}
	return up, nil
}

// deleteUploadFilesAndRecords 는 복사 실패 시 새로 만든 첨부 파일을 되돌린다.
func (a *APIService) deleteUploadFilesAndRecords(ids []string) {
	if len(ids) == 0 {
		return
	}
	_ = a.Dao.WriteUploads(func(uploads map[string]*entity.Upload) (bool, error) {
		for _, id := range ids {
			delete(uploads, id)
		}
		return true, nil
	})
	for _, id := range ids {
		a.removeUploadFile(id)
	}
}

// copyTitle 은 복사본 최상위 문서의 제목. 빈 제목은 화면 표시와 같게 "제목 없음"으로 시작한다.
func copyTitle(title string) string {
	if title == "" {
		title = "제목 없음"
	}
	runes := []rune(title)
	max := maxTitleLength - utf8.RuneCountInString(copySuffix)
	if len(runes) > max {
		runes = runes[:max]
	}
	return string(runes) + copySuffix
}
