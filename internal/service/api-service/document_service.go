package service

import (
	"rotion/internal/db/entity"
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

// ListChildren 은 사이드바 트리용으로 parentID 의 직계 자식(보관되지 않은 것)을 생성순으로 돌려준다.
func (a *APIService) ListChildren(userID, parentID string) []entity.Document {
	result := []entity.Document{}
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		for _, d := range docs {
			if d.UserID == userID && d.ParentID == parentID && !d.IsArchived {
				result = append(result, *d)
			}
		}
	})
	sort.Slice(result, func(i, j int) bool { return result[i].CreatedAt.Before(result[j].CreatedAt) })
	return result
}

// Search 는 보관되지 않은 문서 중 제목에 query 가 포함된 것을 최근 수정순으로 돌려준다. query 가 비면 전체.
func (a *APIService) Search(userID, query string) []entity.Document {
	query = strings.ToLower(strings.TrimSpace(query))
	result := []entity.Document{}
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		for _, d := range docs {
			if d.UserID == userID && !d.IsArchived && strings.Contains(strings.ToLower(d.Title), query) {
				result = append(result, *d)
			}
		}
	})
	sortByUpdatedDesc(result)
	return result
}

func (a *APIService) ListTrash(userID string) []entity.Document {
	result := []entity.Document{}
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		for _, d := range docs {
			if d.UserID == userID && d.IsArchived {
				result = append(result, *d)
			}
		}
	})
	sortByUpdatedDesc(result)
	return result
}

func (a *APIService) CreateDocument(userID, title, parentID string) (entity.Document, error) {
	title = normalizeTitle(title)
	if utf8.RuneCountInString(title) > maxTitleLength {
		return entity.Document{}, service.ErrInvalidInput
	}

	now := time.Now()
	doc := &entity.Document{
		ID:        uuid.NewString(),
		UserID:    userID,
		Title:     title,
		ParentID:  parentID,
		CreatedAt: now,
		UpdatedAt: now,
	}

	err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		if parentID != "" {
			parent, ok := docs[parentID]
			if !ok || parent.UserID != userID {
				return false, service.ErrNotFound
			}
			if parent.IsArchived {
				return false, service.ErrArchivedDocument
			}
		}
		docs[doc.ID] = doc
		return true, nil
	})
	if err != nil {
		return entity.Document{}, err
	}
	return *doc, nil
}

func (a *APIService) GetDocument(userID, docID string) (entity.Document, string, error) {
	doc, ok := a.findOwned(userID, docID)
	if !ok {
		return entity.Document{}, "", service.ErrNotFound
	}
	content, err := a.Dao.GetContent(docID)
	if err != nil {
		return entity.Document{}, "", err
	}
	return doc, content, nil
}

func (a *APIService) UpdateDocument(userID, docID string, in service.UpdateDocumentInput) (entity.Document, error) {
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

	var updated entity.Document
	err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		d, ok := docs[docID]
		if !ok || d.UserID != userID {
			return false, service.ErrNotFound
		}
		if d.IsArchived {
			return false, service.ErrArchivedDocument
		}
		// 본문은 메타데이터 저장 전에 먼저 써서, 본문 저장 실패 시 updatedAt 이 바뀌지 않게 한다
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
		d.UpdatedAt = time.Now()
		updated = *d
		return true, nil
	})
	return updated, err
}

// ArchiveDocument 는 문서와 모든 하위 문서를 휴지통으로 보낸다.
func (a *APIService) ArchiveDocument(userID, docID string) error {
	return a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		d, ok := docs[docID]
		if !ok || d.UserID != userID {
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
func (a *APIService) RestoreDocument(userID, docID string) error {
	return a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		d, ok := docs[docID]
		if !ok || d.UserID != userID {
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
func (a *APIService) RemoveDocument(userID, docID string) error {
	var removed []string
	err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		d, ok := docs[docID]
		if !ok || d.UserID != userID {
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
	for _, id := range removed {
		if err := a.Dao.DeleteContent(id); err != nil {
			logger.Warnf("[Service] failed to delete content file (id: %s): %v", id, err)
		}
	}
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

func (a *APIService) findOwned(userID, docID string) (entity.Document, bool) {
	var doc entity.Document
	var ok bool
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		if d, exists := docs[docID]; exists && d.UserID == userID {
			doc, ok = *d, true
		}
	})
	return doc, ok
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

func sortByUpdatedDesc(list []entity.Document) {
	sort.Slice(list, func(i, j int) bool { return list[i].UpdatedAt.After(list[j].UpdatedAt) })
}
