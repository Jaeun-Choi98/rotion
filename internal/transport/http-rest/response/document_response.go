package response

import (
	"rotion/internal/repository/entity"
	"rotion/internal/service"
	"time"
)

// UserResponse 는 로그인한 본인 정보. 원래 로그인 ID 는 저장하지 않으므로 없다.
type UserResponse struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"` // "admin" | "user"
}

// AdminUserResponse 는 관리자용 사용자 목록. idHash 는 관리자 API 에서만 돌려주고, pwdHash 는 돌려주지 않는다.
// id 는 팀 구성원/워크스페이스가 참조하는 내부 식별자.
type AdminUserResponse struct {
	IDHash    string    `json:"idHash"`
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"createdAt"`
}

type WorkspaceResponse struct {
	ID   string `json:"id"`
	Type string `json:"type"` // "personal" | "team"
	Name string `json:"name"`
}

type DocumentResponse struct {
	ID          string    `json:"id"`
	WorkspaceID string    `json:"workspaceId"`
	Title       string    `json:"title"`
	ParentID    string    `json:"parentId"`
	IsArchived  bool      `json:"isArchived"`
	IsPublished bool      `json:"isPublished"`
	Width       string    `json:"width"`
	Version     int64     `json:"version"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type DocumentDetailResponse struct {
	DocumentResponse
	Content string `json:"content"`
}

type TeamResponse struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	MemberIDs []string  `json:"memberIds"`
	CreatedAt time.Time `json:"createdAt"`
}

func ToPrincipalResponse(p service.Principal) UserResponse {
	role := "user"
	if p.IsAdmin {
		role = "admin"
	}
	return UserResponse{ID: p.ID, Name: p.Name, Role: role}
}

func ToAdminUserResponse(u entity.User) AdminUserResponse {
	return AdminUserResponse{IDHash: u.IDHash, ID: u.ID, Name: u.Name, CreatedAt: u.CreatedAt}
}

func ToUserListResponse(list []entity.User) []AdminUserResponse {
	result := make([]AdminUserResponse, 0, len(list))
	for _, u := range list {
		result = append(result, ToAdminUserResponse(u))
	}
	return result
}

func ToWorkspaceListResponse(list []service.Workspace) []WorkspaceResponse {
	result := make([]WorkspaceResponse, 0, len(list))
	for _, w := range list {
		result = append(result, WorkspaceResponse{ID: w.ID, Type: w.Type, Name: w.Name})
	}
	return result
}

func ToDocumentResponse(d entity.Document) DocumentResponse {
	return DocumentResponse{
		ID:          d.ID,
		WorkspaceID: d.WorkspaceID,
		Title:       d.Title,
		ParentID:    d.ParentID,
		IsArchived:  d.IsArchived,
		IsPublished: d.IsPublished,
		Width:       d.Width,
		Version:     d.Version,
		CreatedAt:   d.CreatedAt,
		UpdatedAt:   d.UpdatedAt,
	}
}

func ToDocumentListResponse(list []entity.Document) []DocumentResponse {
	result := make([]DocumentResponse, 0, len(list))
	for _, d := range list {
		result = append(result, ToDocumentResponse(d))
	}
	return result
}

func ToTeamResponse(t entity.Team) TeamResponse {
	members := t.MemberIDs
	if members == nil {
		members = []string{}
	}
	return TeamResponse{ID: t.ID, Name: t.Name, MemberIDs: members, CreatedAt: t.CreatedAt}
}

func ToTeamListResponse(list []entity.Team) []TeamResponse {
	result := make([]TeamResponse, 0, len(list))
	for _, t := range list {
		result = append(result, ToTeamResponse(t))
	}
	return result
}

type UploadResponse struct {
	ID       string `json:"id"`
	URL      string `json:"url"`
	Name     string `json:"name"`
	MimeType string `json:"mimeType"`
	Size     int64  `json:"size"`
}

func ToUploadResponse(u entity.Upload) UploadResponse {
	return UploadResponse{ID: u.ID, URL: "/api/files/" + u.ID, Name: u.Name, MimeType: u.MimeType, Size: u.Size}
}

type UnusedUploadResponse struct {
	ID             string    `json:"id"`
	Name           string    `json:"name"`
	MimeType       string    `json:"mimeType"`
	Size           int64     `json:"size"`
	CreatedAt      time.Time `json:"createdAt"`
	DocumentID     string    `json:"documentId"`
	DocumentTitle  string    `json:"documentTitle"`
	DocumentExists bool      `json:"documentExists"`
	WorkspaceName  string    `json:"workspaceName"`
}

type UnusedUploadReportResponse struct {
	GraceHours int                    `json:"graceHours"`
	TotalCount int                    `json:"totalCount"`
	TotalSize  int64                  `json:"totalSize"`
	Items      []UnusedUploadResponse `json:"items"`
}

func ToUnusedUploadReportResponse(r service.UnusedUploadReport) UnusedUploadReportResponse {
	items := make([]UnusedUploadResponse, 0, len(r.Items))
	for _, u := range r.Items {
		items = append(items, UnusedUploadResponse{
			ID: u.ID, Name: u.Name, MimeType: u.MimeType, Size: u.Size, CreatedAt: u.CreatedAt,
			DocumentID: u.DocumentID, DocumentTitle: u.DocumentTitle, DocumentExists: u.DocumentExists, WorkspaceName: u.WorkspaceName,
		})
	}
	return UnusedUploadReportResponse{GraceHours: r.GraceHours, TotalCount: r.TotalCount, TotalSize: r.TotalSize, Items: items}
}

type CleanupUploadsResponse struct {
	DeletedCount int   `json:"deletedCount"`
	DeletedSize  int64 `json:"deletedSize"`
}
