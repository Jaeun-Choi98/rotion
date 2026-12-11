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

// GET /api/documents?parentId=
func (c *Controller) HandleListChildren(ctx *gin.Context) {
	list := c.ApiService.ListChildren(userID(ctx), ctx.Query("parentId"))
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentListResponse(list)))
}

// GET /api/documents/search?q=
func (c *Controller) HandleSearch(ctx *gin.Context) {
	list := c.ApiService.Search(userID(ctx), ctx.Query("q"))
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentListResponse(list)))
}

// GET /api/documents/trash
func (c *Controller) HandleListTrash(ctx *gin.Context) {
	list := c.ApiService.ListTrash(userID(ctx))
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentListResponse(list)))
}

// POST /api/documents
func (c *Controller) HandleCreateDocument(ctx *gin.Context) {
	var req request.CreateDocumentRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	doc, err := c.ApiService.CreateDocument(userID(ctx), req.Title, req.ParentID)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentResponse(doc)))
}

// GET /api/documents/:id
func (c *Controller) HandleGetDocument(ctx *gin.Context) {
	doc, content, err := c.ApiService.GetDocument(userID(ctx), ctx.Param("id"))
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
	doc, err := c.ApiService.UpdateDocument(userID(ctx), ctx.Param("id"), service.UpdateDocumentInput{
		Title:       req.Title,
		Content:     req.Content,
		IsPublished: req.IsPublished,
	})
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToDocumentResponse(doc)))
}

// POST /api/documents/:id/archive
func (c *Controller) HandleArchiveDocument(ctx *gin.Context) {
	if err := c.ApiService.ArchiveDocument(userID(ctx), ctx.Param("id")); err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// POST /api/documents/:id/restore
func (c *Controller) HandleRestoreDocument(ctx *gin.Context) {
	if err := c.ApiService.RestoreDocument(userID(ctx), ctx.Param("id")); err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// DELETE /api/documents/:id
func (c *Controller) HandleRemoveDocument(ctx *gin.Context) {
	if err := c.ApiService.RemoveDocument(userID(ctx), ctx.Param("id")); err != nil {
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
