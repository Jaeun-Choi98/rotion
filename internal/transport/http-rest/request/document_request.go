package request

type CreateDocumentRequest struct {
	WorkspaceID string `json:"workspaceId" binding:"required"`
	Title       string `json:"title"`
	ParentID    string `json:"parentId"`
}

// UpdateDocumentRequest 는 PATCH 용. nil 인 필드는 변경하지 않는다.
type UpdateDocumentRequest struct {
	Title       *string `json:"title"`
	Content     *string `json:"content"`
	IsPublished *bool   `json:"isPublished"`
	Width       *string `json:"width"` // "" | "narrow" | "wide" | "full"
	// 제목/본문 수정 시 기준 버전. 생략하면 충돌 검사 없이 덮어쓴다.
	BaseVersion *int64 `json:"baseVersion"`
}

// CopyDocumentRequest 는 문서(하위 문서 포함)를 붙여넣을 위치. parentId 가 비면 최상위.
type CopyDocumentRequest struct {
	WorkspaceID string `json:"workspaceId" binding:"required"`
	ParentID    string `json:"parentId"`
}
