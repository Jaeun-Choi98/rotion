package response

import (
	"rotion/internal/db/entity"
	"rotion/internal/service"
	"time"
)

type UserResponse struct {
	ID       string `json:"id"`
	Username string `json:"username"`
	Name     string `json:"name"`
	Role     string `json:"role"` // "admin" | "user"
}

// AdminUserResponse 는 관리자 사용자 목록용
type AdminUserResponse struct {
	ID        string    `json:"id"`
	Username  string    `json:"username"`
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
	return UserResponse{ID: p.ID, Username: p.Username, Name: p.Name, Role: role}
}

func ToUserListResponse(list []entity.User) []AdminUserResponse {
	result := make([]AdminUserResponse, 0, len(list))
	for _, u := range list {
		result = append(result, AdminUserResponse{ID: u.ID, Username: u.Username, Name: u.Name, CreatedAt: u.CreatedAt})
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
