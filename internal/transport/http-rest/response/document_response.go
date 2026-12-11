package response

import (
	"rotion/internal/db/entity"
	"time"
)

type UserResponse struct {
	ID       string `json:"id"`
	Username string `json:"username"`
	Name     string `json:"name"`
}

type DocumentResponse struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	ParentID    string    `json:"parentId"`
	IsArchived  bool      `json:"isArchived"`
	IsPublished bool      `json:"isPublished"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type DocumentDetailResponse struct {
	DocumentResponse
	Content string `json:"content"`
}

func ToUserResponse(u *entity.User) UserResponse {
	return UserResponse{ID: u.ID, Username: u.Username, Name: u.Name}
}

func ToDocumentResponse(d entity.Document) DocumentResponse {
	return DocumentResponse{
		ID:          d.ID,
		Title:       d.Title,
		ParentID:    d.ParentID,
		IsArchived:  d.IsArchived,
		IsPublished: d.IsPublished,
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
