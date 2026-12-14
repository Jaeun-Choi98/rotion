package controller

import (
	"net/http"
	"rotion/internal/service"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/request"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

// 본문(BlockNote JSON)을 포함한 요청 바디 최대 크기
const maxBodyBytes = 6 << 20

// GET /api/documents?workspaceId=&parentId=
func (c *Controller) HandleListChildren(ctx *gin.Context) {
	list, err := c.ApiService.ListChildren(principal(ctx), ctx.Query("workspaceId"), ctx.Query("parentId"))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentListResponse(list)))
}

// GET /api/documents/search?workspaceId=&q=
func (c *Controller) HandleSearch(ctx *gin.Context) {
	list, err := c.ApiService.Search(principal(ctx), ctx.Query("workspaceId"), ctx.Query("q"))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentListResponse(list)))
}

// GET /api/documents/trash?workspaceId=
func (c *Controller) HandleListTrash(ctx *gin.Context) {
	list, err := c.ApiService.ListTrash(principal(ctx), ctx.Query("workspaceId"))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentListResponse(list)))
}

// POST /api/documents
func (c *Controller) HandleCreateDocument(ctx *gin.Context) {
	var req request.CreateDocumentRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	doc, err := c.ApiService.CreateDocument(principal(ctx), req.WorkspaceID, req.Title, req.ParentID)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentResponse(doc)))
}

// GET /api/documents/:id
func (c *Controller) HandleGetDocument(ctx *gin.Context) {
	doc, content, err := c.ApiService.GetDocument(principal(ctx), ctx.Param("id"))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.DocumentDetailResponse{
		DocumentResponse: response.ToDocumentResponse(doc),
		Content:          content,
	}))
}

// PATCH /api/documents/:id
func (c *Controller) HandleUpdateDocument(ctx *gin.Context) {
	ctx.Request.Body = http.MaxBytesReader(ctx.Writer, ctx.Request.Body, maxBodyBytes)
	var req request.UpdateDocumentRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	doc, err := c.ApiService.UpdateDocument(principal(ctx), ctx.Param("id"), service.UpdateDocumentInput{
		Title:       req.Title,
		Content:     req.Content,
		IsPublished: req.IsPublished,
		Width:       req.Width,
		BaseVersion: req.BaseVersion,
	})
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentResponse(doc)))
}

// POST /api/documents/:id/archive
func (c *Controller) HandleArchiveDocument(ctx *gin.Context) {
	if err := c.ApiService.ArchiveDocument(principal(ctx), ctx.Param("id")); err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// POST /api/documents/:id/move
func (c *Controller) HandleMoveDocument(ctx *gin.Context) {
	var req request.MoveDocumentRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	doc, err := c.ApiService.MoveDocument(principal(ctx), ctx.Param("id"), req.ParentID, req.BeforeID, req.AfterID)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentResponse(doc)))
}

// POST /api/documents/:id/copy
func (c *Controller) HandleCopyDocument(ctx *gin.Context) {
	var req request.CopyDocumentRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	doc, err := c.ApiService.CopyDocument(principal(ctx), ctx.Param("id"), req.WorkspaceID, req.ParentID)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentResponse(doc)))
}

// POST /api/documents/:id/restore
func (c *Controller) HandleRestoreDocument(ctx *gin.Context) {
	if err := c.ApiService.RestoreDocument(principal(ctx), ctx.Param("id")); err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// DELETE /api/documents/:id
func (c *Controller) HandleRemoveDocument(ctx *gin.Context) {
	if err := c.ApiService.RemoveDocument(principal(ctx), ctx.Param("id")); err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// GET /api/public/documents/:id
func (c *Controller) HandleGetPublishedDocument(ctx *gin.Context) {
	doc, content, err := c.ApiService.GetPublishedDocument(ctx.Param("id"))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.DocumentDetailResponse{
		DocumentResponse: response.ToDocumentResponse(doc),
		Content:          content,
	}))
}
