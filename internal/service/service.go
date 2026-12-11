package service

import (
	"errors"
	"rotion/internal/db/entity"
)

var (
	ErrInvalidInput     = errors.New("invalid input")
	ErrNotFound         = errors.New("not found")
	ErrDuplicateUser    = errors.New("username already exists")
	ErrInvalidLogin     = errors.New("invalid username or password")
	ErrArchivedDocument = errors.New("document is archived")
)

type UpdateDocumentInput struct {
	Title       *string
	Content     *string
	IsPublished *bool
}

type APIServcieInterface interface {
	// 인증
	Signup(username, name, password string) (*entity.User, error)
	Login(username, password string) (*entity.User, error)
	GetUser(userID string) (*entity.User, error)

	// 문서
	ListChildren(userID, parentID string) []entity.Document
	Search(userID, query string) []entity.Document
	ListTrash(userID string) []entity.Document
	CreateDocument(userID, title, parentID string) (entity.Document, error)
	GetDocument(userID, docID string) (entity.Document, string, error)
	UpdateDocument(userID, docID string, in UpdateDocumentInput) (entity.Document, error)
	ArchiveDocument(userID, docID string) error
	RestoreDocument(userID, docID string) error
	RemoveDocument(userID, docID string) error
	GetPublishedDocument(docID string) (entity.Document, string, error)

	Close() error
}
