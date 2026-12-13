package service

import (
	"errors"
	"io"
	"mime"
	"path/filepath"
	dbhandler "rotion/internal/db/db-handler"
	"rotion/internal/db/entity"
	"rotion/internal/service"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jaeun-Choi98/modules/logger"
	"github.com/google/uuid"
)

const maxUploadNameLen = 200

// UploadFile 은 문서에 첨부 파일을 저장한다. 문서에 접근할 수 있는 사용자만 가능하다.
func (a *APIService) UploadFile(p service.Principal, docID, name string, r io.Reader) (entity.Upload, error) {
	if _, err := a.authorizeDocument(p, docID); err != nil {
		return entity.Upload{}, err
	}
	var archived bool
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		if d, ok := docs[docID]; ok {
			archived = d.IsArchived
		}
	})
	if archived {
		return entity.Upload{}, service.ErrArchivedDocument
	}

	up := entity.Upload{
		ID:         uuid.NewString(),
		DocumentID: docID,
		Name:       cleanFileName(name),
		CreatedBy:  p.ID,
		CreatedAt:  time.Now(),
	}
	up.MimeType = mime.TypeByExtension(strings.ToLower(filepath.Ext(up.Name)))
	if up.MimeType == "" {
		up.MimeType = "application/octet-stream"
	}

	size, err := a.Dao.SaveUploadFile(up.ID, r, int64(a.Config.MaxUploadMB)<<20)
	if errors.Is(err, dbhandler.ErrTooLarge) {
		return entity.Upload{}, service.ErrFileTooLarge
	}
	if err != nil {
		return entity.Upload{}, err
	}
	if size == 0 {
		a.removeUploadFile(up.ID)
		return entity.Upload{}, service.ErrInvalidInput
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

// GetUploadFile 은 첨부 파일 정보와 저장 경로를 돌려준다.
// p 가 nil 이면(로그인 안 함) 게시된 문서의 첨부 파일만 허용한다. 권한이 없으면 존재 여부를 숨기기 위해 NotFound.
func (a *APIService) GetUploadFile(p *service.Principal, fileID string) (entity.Upload, string, error) {
	var up entity.Upload
	var ok bool
	a.Dao.ReadUploads(func(uploads map[string]*entity.Upload) {
		if u, exists := uploads[fileID]; exists {
			up, ok = *u, true
		}
	})
	if !ok {
		return entity.Upload{}, "", service.ErrNotFound
	}

	var workspaceID string
	var public bool
	a.Dao.ReadDocuments(func(docs map[string]*entity.Document) {
		if d, exists := docs[up.DocumentID]; exists {
			workspaceID = d.WorkspaceID
			public = d.IsPublished && !d.IsArchived
		}
	})
	allowed := workspaceID != "" && (public || (p != nil && a.canAccess(*p, workspaceID)))
	if !allowed {
		return entity.Upload{}, "", service.ErrNotFound
	}

	path, err := a.Dao.UploadFilePath(up.ID)
	if err != nil {
		return entity.Upload{}, "", err
	}
	return up, path, nil
}

// deleteUploadsOf 는 영구 삭제된 문서들의 첨부 파일을 지운다.
func (a *APIService) deleteUploadsOf(docIDs []string) {
	target := make(map[string]bool, len(docIDs))
	for _, id := range docIDs {
		target[id] = true
	}
	var removed []string
	err := a.Dao.WriteUploads(func(uploads map[string]*entity.Upload) (bool, error) {
		for id, u := range uploads {
			if target[u.DocumentID] {
				removed = append(removed, id)
				delete(uploads, id)
			}
		}
		return len(removed) > 0, nil
	})
	if err != nil {
		logger.Warnf("[Service] failed to update upload list: %v", err)
		return
	}
	for _, id := range removed {
		a.removeUploadFile(id)
	}
}

func (a *APIService) removeUploadFile(id string) {
	if err := a.Dao.DeleteUploadFile(id); err != nil {
		logger.Warnf("[Service] failed to delete upload file (id: %s): %v", id, err)
	}
}

// cleanFileName 은 경로 구분자/제어 문자를 제거하고 길이를 제한한다 (다운로드 파일명으로만 쓰인다).
func cleanFileName(name string) string {
	name = filepath.Base(strings.ReplaceAll(name, "\\", "/"))
	name = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f || r == '"' {
			return -1
		}
		return r
	}, name)
	name = strings.TrimSpace(name)
	if name == "" || name == "." || name == "/" {
		name = "file"
	}
	for len(name) > maxUploadNameLen {
		_, size := utf8.DecodeLastRuneInString(name)
		name = name[:len(name)-size]
	}
	return name
}
