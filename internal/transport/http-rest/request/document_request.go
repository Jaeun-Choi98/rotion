package request

type CreateDocumentRequest struct {
	Title    string `json:"title"`
	ParentID string `json:"parentId"`
}

// UpdateDocumentRequest 는 PATCH 용. nil 인 필드는 변경하지 않는다.
type UpdateDocumentRequest struct {
	Title       *string `json:"title"`
	Content     *string `json:"content"`
	IsPublished *bool   `json:"isPublished"`
}
