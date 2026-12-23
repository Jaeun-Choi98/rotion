package service

import (
	"errors"
	"io"
	"rotion/internal/repository/entity"
)

var (
	ErrInvalidInput     = errors.New("invalid input")
	ErrNotFound         = errors.New("not found")
	ErrForbidden        = errors.New("forbidden")
	ErrDuplicateUser    = errors.New("user id already exists")
	ErrDuplicateTeam    = errors.New("team name already exists")
	ErrInvalidLogin     = errors.New("invalid id or password")
	ErrArchivedDocument = errors.New("document is archived")
	ErrFileTooLarge     = errors.New("file too large")
	ErrVersionConflict  = errors.New("document was modified by another user")
)

// Principal 은 요청한 사용자. 세션에서 만든 경우 ID/IsAdmin 만 채워져 있다.
// ID 는 일반 사용자의 내부 식별자(uuid) 또는 config.AdminID.
type Principal struct {
	ID      string
	Name    string
	IsAdmin bool
}

// SessionRevoker 는 사용자의 로그인 세션을 모두 끊는다 (사용자 삭제, 비밀번호 재설정).
type SessionRevoker interface {
	DeleteUser(userID string) int
}

const (
	WorkspacePersonal = "personal"
	WorkspaceTeam     = "team"
)

// Workspace 는 문서 묶음 단위. 개인(사용자당 1개) 또는 팀.
type Workspace struct {
	ID   string
	Type string
	Name string
}

// UnusedUpload 는 어느 문서에서도 쓰지 않는 첨부 파일.
type UnusedUpload struct {
	entity.Upload
	DocumentTitle  string
	DocumentExists bool
	WorkspaceName  string
}

type UnusedUploadReport struct {
	GraceHours int
	TotalCount int
	TotalSize  int64
	Items      []UnusedUpload
}

type UpdateDocumentInput struct {
	Title       *string
	Content     *string
	IsPublished *bool
	Width       *string
	// 제목/본문 수정 시 클라이언트가 알고 있는 버전. 서버 버전과 다르면 ErrVersionConflict. nil 이면 검사하지 않는다(덮어쓰기).
	BaseVersion *int64
}

type APIServcieInterface interface {
	// 인증
	Login(id, password string) (Principal, error)
	GetPrincipal(id string, isAdmin bool) (Principal, error)

	// 워크스페이스
	ListWorkspaces(p Principal) []Workspace

	// 문서
	ListChildren(p Principal, workspaceID, parentID string) ([]entity.Document, error)
	Search(p Principal, workspaceID, query string) ([]entity.Document, error)
	ListTrash(p Principal, workspaceID string) ([]entity.Document, error)
	CreateDocument(p Principal, workspaceID, title, parentID string) (entity.Document, error)
	GetDocument(p Principal, docID string) (entity.Document, string, error)
	UpdateDocument(p Principal, docID string, in UpdateDocumentInput) (entity.Document, error)
	MoveDocument(p Principal, docID, parentID, beforeID, afterID string) (entity.Document, error)
	CopyDocument(p Principal, docID, targetWorkspaceID, targetParentID string) (entity.Document, error)
	ArchiveDocument(p Principal, docID string) error
	RestoreDocument(p Principal, docID string) error
	RemoveDocument(p Principal, docID string) error
	GetPublishedDocument(docID string) (entity.Document, string, error)

	// 첨부 파일
	UploadFile(p Principal, docID, name string, r io.Reader) (entity.Upload, error)
	GetUploadFile(p *Principal, fileID string) (entity.Upload, string, error)
	ListUnusedUploads(p Principal) (UnusedUploadReport, error)
	// CleanupUploads 는 삭제한 개수와 크기(바이트)를 돌려준다.
	CleanupUploads(p Principal, ids []string) (int, int64, error)

	// 사용자 관리 (관리자). 사용자는 idHash 로 지정한다.
	ListUsers(p Principal) ([]entity.User, error)
	AddUser(p Principal, name, id, password string) (entity.User, error)
	DeleteUser(p Principal, idHash string) error
	ResetPassword(p Principal, idHash, newPassword string) error
	ListTeams(p Principal) ([]entity.Team, error)
	CreateTeam(p Principal, name string, memberIDs []string) (entity.Team, error)
	UpdateTeam(p Principal, teamID string, name *string, memberIDs *[]string) (entity.Team, error)
	DeleteTeam(p Principal, teamID string) error

	Close() error
}
