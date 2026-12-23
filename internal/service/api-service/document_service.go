package service

import (
	"rotion/internal/repository/entity"
	"rotion/internal/service"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jaeun-Choi98/modules/logger"
	"github.com/google/uuid"
)

const (
	maxTitleLength  = 200
	maxContentBytes = 5 << 20 // 5MB
)

/**
 * 권한 확인 순서: (문서 테이블 읽기 →) canAccess(사용자/팀 테이블 읽기) → 문서 테이블 쓰기.
 * 테이블 락을 중첩하지 않기 위해 권한 확인은 항상 문서 쓰기 콜백 밖에서 한다.
 * 접근 권한이 없는 문서는 존재 여부를 숨기기 위해 ErrNotFound 로 응답한다.
 */

// listInWorkspace 는 워크스페이스 접근 권한을 확인한 뒤 filter 를 만족하는 문서를 돌려준다.
func (a *APIService) listInWorkspace(p service.Principal, workspaceID string, filter func(*entity.Document) bool) ([]entity.Document, error) {
	if workspaceID == "" {
		return nil, service.ErrInvalidInput
	}
	if !a.canAccess(p, workspaceID) {
		return nil, service.ErrNotFound
	}
	result := []entity.Document{}
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		for _, d := range docs {
			if d.WorkspaceID == workspaceID && filter(d) {
				result = append(result, *d)
			}
		}
	})
	return result, nil
}

// ListChildren 은 사이드바 트리용으로 parentID 의 직계 자식(보관되지 않은 것)을 순서대로 돌려준다.
func (a *APIService) ListChildren(p service.Principal, workspaceID, parentID string) ([]entity.Document, error) {
	result, err := a.listInWorkspace(p, workspaceID, func(d *entity.Document) bool {
		return d.ParentID == parentID && !d.IsArchived
	})
	sort.Slice(result, func(i, j int) bool { return siblingLess(&result[i], &result[j]) })
	return result, err
}

// siblingLess 는 같은 부모 안의 정렬 기준: Order, 같으면 생성순.
func siblingLess(a, b *entity.Document) bool {
	if a.Order != b.Order {
		return a.Order < b.Order
	}
	return a.CreatedAt.Before(b.CreatedAt)
}

// nextOrder 는 parentID 아래 맨 끝에 놓일 Order 값이다. docs 잠금 안에서 호출한다.
func nextOrder(docs map[string]*entity.Document, workspaceID, parentID string) int {
	n := 0
	for _, d := range docs {
		if d.WorkspaceID == workspaceID && d.ParentID == parentID && d.Order >= n {
			n = d.Order + 1
		}
	}
	return n
}

// Search 는 보관되지 않은 문서 중 제목에 query 가 포함된 것을 최근 수정순으로 돌려준다. query 가 비면 전체.
func (a *APIService) Search(p service.Principal, workspaceID, query string) ([]entity.Document, error) {
	query = strings.ToLower(strings.TrimSpace(query))
	result, err := a.listInWorkspace(p, workspaceID, func(d *entity.Document) bool {
		return !d.IsArchived && strings.Contains(strings.ToLower(d.Title), query)
	})
	sortByUpdatedDesc(result)
	return result, err
}

func (a *APIService) ListTrash(p service.Principal, workspaceID string) ([]entity.Document, error) {
	result, err := a.listInWorkspace(p, workspaceID, func(d *entity.Document) bool { return d.IsArchived })
	sortByUpdatedDesc(result)
	return result, err
}

func (a *APIService) CreateDocument(p service.Principal, workspaceID, title, parentID string) (entity.Document, error) {
	title = normalizeTitle(title)
	if utf8.RuneCountInString(title) > maxTitleLength || workspaceID == "" {
		return entity.Document{}, service.ErrInvalidInput
	}
	if !a.canAccess(p, workspaceID) {
		return entity.Document{}, service.ErrNotFound
	}

	now := time.Now()
	doc := &entity.Document{
		ID:          uuid.NewString(),
		WorkspaceID: workspaceID,
		CreatedBy:   p.ID,
		Title:       title,
		ParentID:    parentID,
		Version:     1,
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		if parentID != "" {
			parent, ok := docs[parentID]
			// 부모는 같은 워크스페이스에 있어야 한다
			if !ok || parent.WorkspaceID != workspaceID {
				return false, service.ErrNotFound
			}
			if parent.IsArchived {
				return false, service.ErrArchivedDocument
			}
		}
		doc.Order = nextOrder(docs, workspaceID, parentID)
		docs[doc.ID] = doc
		return true, nil
	})
	if err != nil {
		return entity.Document{}, err
	}
	return *doc, nil
}

// authorizeDocument 는 문서가 존재하고 접근 권한이 있으면 문서의 워크스페이스 id 를 돌려준다.
func (a *APIService) authorizeDocument(p service.Principal, docID string) (string, error) {
	var workspaceID string
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		if d, ok := docs[docID]; ok {
			workspaceID = d.WorkspaceID
		}
	})
	if workspaceID == "" || !a.canAccess(p, workspaceID) {
		return "", service.ErrNotFound
	}
	return workspaceID, nil
}

func (a *APIService) GetDocument(p service.Principal, docID string) (entity.Document, string, error) {
	if _, err := a.authorizeDocument(p, docID); err != nil {
		return entity.Document{}, "", err
	}
	var doc entity.Document
	var ok bool
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		if d, exists := docs[docID]; exists {
			doc, ok = *d, true
		}
	})
	if !ok {
		return entity.Document{}, "", service.ErrNotFound
	}
	content, err := a.Dao.GetContent(docID)
	if err != nil {
		return entity.Document{}, "", err
	}
	return doc, content, nil
}

func (a *APIService) UpdateDocument(p service.Principal, docID string, in service.UpdateDocumentInput) (entity.Document, error) {
	if in.Title != nil {
		t := normalizeTitle(*in.Title)
		if utf8.RuneCountInString(t) > maxTitleLength {
			return entity.Document{}, service.ErrInvalidInput
		}
		in.Title = &t
	}
	if in.Content != nil && len(*in.Content) > maxContentBytes {
		return entity.Document{}, service.ErrInvalidInput
	}
	if in.Width != nil && !validWidth(*in.Width) {
		return entity.Document{}, service.ErrInvalidInput
	}
	if _, err := a.authorizeDocument(p, docID); err != nil {
		return entity.Document{}, err
	}

	editsBody := in.Title != nil || in.Content != nil
	var updated entity.Document
	err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		d, ok := docs[docID]
		if !ok {
			return false, service.ErrNotFound
		}
		if d.IsArchived {
			return false, service.ErrArchivedDocument
		}
		// 다른 사용자가 먼저 제목/본문을 바꿨으면 덮어쓰지 않는다
		if editsBody && in.BaseVersion != nil && *in.BaseVersion != d.Version {
			return false, service.ErrVersionConflict
		}
		// 본문은 메타데이터 저장 전에 먼저 써서, 본문 저장 실패 시 메타데이터가 바뀌지 않게 한다
		if in.Content != nil {
			if err := a.Dao.SaveContent(docID, *in.Content); err != nil {
				return false, err
			}
		}
		if in.Title != nil {
			d.Title = *in.Title
		}
		if in.IsPublished != nil {
			d.IsPublished = *in.IsPublished
		}
		// 폭은 게시 설정처럼 보기 설정이라 버전(충돌 감지)에 포함하지 않는다
		if in.Width != nil {
			d.Width = *in.Width
		}
		if editsBody {
			d.Version++
		}
		d.UpdatedAt = time.Now()
		updated = *d
		return true, nil
	})
	return updated, err
}

// MoveDocument 는 문서(하위 문서 포함)를 같은 워크스페이스의 parentID 아래로 옮긴다. parentID 가 비면 최상위.
// 자기 자신이나 자신의 하위 문서 아래로는 옮길 수 없다.
// beforeID/afterID 를 주면 그 형제 문서의 앞/뒤에 놓고(같은 부모 안 순서 바꾸기 포함), 없으면 맨 끝에 놓는다.
func (a *APIService) MoveDocument(p service.Principal, docID, parentID, beforeID, afterID string) (entity.Document, error) {
	anchorID := beforeID
	if anchorID == "" {
		anchorID = afterID
	}
	if docID == parentID || (beforeID != "" && afterID != "") || anchorID == docID {
		return entity.Document{}, service.ErrInvalidInput
	}
	if _, err := a.authorizeDocument(p, docID); err != nil {
		return entity.Document{}, err
	}
	var moved entity.Document
	err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		d, ok := docs[docID]
		if !ok {
			return false, service.ErrNotFound
		}
		if d.IsArchived {
			return false, service.ErrArchivedDocument
		}
		if d.ParentID == parentID && anchorID == "" {
			moved = *d
			return false, nil // 이미 그 자리에 있다
		}
		if err := checkPasteTarget(docs, d.WorkspaceID, parentID); err != nil {
			return false, err
		}
		for _, id := range descendants(docs, docID) {
			if id == parentID {
				return false, service.ErrInvalidInput
			}
		}
		if anchorID != "" {
			// 기준 문서는 옮겨 갈 부모의 (휴지통이 아닌) 자식이어야 한다
			anchor, ok := docs[anchorID]
			if !ok || anchor.WorkspaceID != d.WorkspaceID || anchor.ParentID != parentID || anchor.IsArchived {
				return false, service.ErrNotFound
			}
			// 형제들을 지금 순서대로 늘어놓고 기준 앞/뒤에 끼운 뒤 0부터 다시 번호를 매긴다
			siblings := []*entity.Document{}
			for _, s := range docs {
				if s.WorkspaceID == d.WorkspaceID && s.ParentID == parentID && s.ID != docID {
					siblings = append(siblings, s)
				}
			}
			sort.Slice(siblings, func(i, j int) bool { return siblingLess(siblings[i], siblings[j]) })
			ordered := make([]*entity.Document, 0, len(siblings)+1)
			for _, s := range siblings {
				if s.ID == beforeID {
					ordered = append(ordered, d)
				}
				ordered = append(ordered, s)
				if s.ID == afterID {
					ordered = append(ordered, d)
				}
			}
			for i, s := range ordered {
				s.Order = i
			}
		} else {
			d.Order = nextOrder(docs, d.WorkspaceID, parentID)
		}
		d.ParentID = parentID
		d.UpdatedAt = time.Now()
		moved = *d
		return true, nil
	})
	return moved, err
}

// ArchiveDocument 는 문서와 모든 하위 문서를 휴지통으로 보낸다.
func (a *APIService) ArchiveDocument(p service.Principal, docID string) error {
	if _, err := a.authorizeDocument(p, docID); err != nil {
		return err
	}
	return a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		if _, ok := docs[docID]; !ok {
			return false, service.ErrNotFound
		}
		now := time.Now()
		for _, id := range append([]string{docID}, descendants(docs, docID)...) {
			docs[id].IsArchived = true
			docs[id].UpdatedAt = now
		}
		return true, nil
	})
}

// RestoreDocument 는 문서와 하위 문서를 복원한다. 부모가 아직 휴지통에 있으면 최상위로 옮긴다.
func (a *APIService) RestoreDocument(p service.Principal, docID string) error {
	if _, err := a.authorizeDocument(p, docID); err != nil {
		return err
	}
	return a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		d, ok := docs[docID]
		if !ok {
			return false, service.ErrNotFound
		}
		if parent, ok := docs[d.ParentID]; d.ParentID != "" && (!ok || parent.IsArchived) {
			d.ParentID = ""
		}
		now := time.Now()
		for _, id := range append([]string{docID}, descendants(docs, docID)...) {
			docs[id].IsArchived = false
			docs[id].UpdatedAt = now
		}
		return true, nil
	})
}

// RemoveDocument 는 휴지통에 있는 문서와 그 하위 문서를 영구 삭제한다.
func (a *APIService) RemoveDocument(p service.Principal, docID string) error {
	if _, err := a.authorizeDocument(p, docID); err != nil {
		return err
	}
	var removed []string
	err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		d, ok := docs[docID]
		if !ok {
			return false, service.ErrNotFound
		}
		if !d.IsArchived {
			return false, service.ErrInvalidInput
		}
		removed = append([]string{docID}, descendants(docs, docID)...)
		for _, id := range removed {
			delete(docs, id)
		}
		return true, nil
	})
	if err != nil {
		return err
	}
	a.deleteContents(removed)
	return nil
}

// GetPublishedDocument 는 로그인 없이 볼 수 있는 공개 문서를 돌려준다.
func (a *APIService) GetPublishedDocument(docID string) (entity.Document, string, error) {
	var doc entity.Document
	var ok bool
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		if d, exists := docs[docID]; exists && d.IsPublished && !d.IsArchived {
			doc, ok = *d, true
		}
	})
	if !ok {
		return entity.Document{}, "", service.ErrNotFound
	}
	content, err := a.Dao.GetContent(docID)
	if err != nil {
		return entity.Document{}, "", err
	}
	return doc, content, nil
}

// deleteContents 는 영구 삭제된 문서들의 본문 파일과 첨부 파일을 지운다.
func (a *APIService) deleteContents(ids []string) {
	a.deleteUploadsOf(ids)
	for _, id := range ids {
		if err := a.Dao.DeleteContent(id); err != nil {
			logger.Warnf("[Service] failed to delete content file (id: %s): %v", id, err)
		}
	}
}

// descendants 는 rootID 의 모든 하위 문서 id 를 돌려준다 (rootID 제외).
func descendants(docs map[string]*entity.Document, rootID string) []string {
	children := map[string][]string{}
	for _, d := range docs {
		if d.ParentID != "" {
			children[d.ParentID] = append(children[d.ParentID], d.ID)
		}
	}
	var result []string
	queue := []string{rootID}
	for len(queue) > 0 {
		id := queue[0]
		queue = queue[1:]
		for _, c := range children[id] {
			result = append(result, c)
			queue = append(queue, c)
		}
	}
	return result
}

// 제목은 비워둘 수 있다. 빈 제목은 화면에서 "제목 없음"으로 표시한다.
func normalizeTitle(title string) string {
	return strings.TrimSpace(title)
}

// validWidth 는 페이지 폭 값 확인. 빈 문자열은 기본 폭.
func validWidth(w string) bool {
	switch w {
	case "", "narrow", "wide", "full":
		return true
	}
	return false
}

func sortByUpdatedDesc(list []entity.Document) {
	sort.Slice(list, func(i, j int) bool { return list[i].UpdatedAt.After(list[j].UpdatedAt) })
}
