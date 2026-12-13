package controller

import (
	"errors"
	"mime"
	"net/http"
	"os"
	"rotion/internal/service"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/middleware"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

// 브라우저에서 바로 열어도 되는 형식. 그 외는 다운로드(attachment)로만 내려준다.
var inlineMimeTypes = map[string]bool{
	"image/png": true, "image/jpeg": true, "image/gif": true, "image/webp": true, "image/bmp": true,
	"image/avif": true, "image/svg+xml": true,
	"video/mp4": true, "video/webm": true, "video/ogg": true,
	"audio/mpeg": true, "audio/ogg": true, "audio/wav": true, "audio/x-wav": true, "audio/webm": true,
	"audio/mp4": true, "audio/aac": true, "audio/flac": true,
	"application/pdf": true,
}

// POST /api/documents/:id/files (multipart/form-data, 필드명 "file")
// 메모리에 올리지 않고 스트림으로 바로 파일에 저장한다.
func (c *Controller) HandleUploadFile(ctx *gin.Context) {
	limit := int64(c.Config.MaxUploadMB)<<20 + 1<<20 // multipart 헤더 여유분
	ctx.Request.Body = http.MaxBytesReader(ctx.Writer, ctx.Request.Body, limit)

	reader, err := ctx.Request.MultipartReader()
	if err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	for {
		part, err := reader.NextPart()
		if err != nil {
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				serviceError(ctx, service.ErrFileTooLarge)
				return
			}
			ctx.Error(httperr.BADREQUEST.Add(errors.New("file field is required"), response.INVAILD_DATA))
			return
		}
		if part.FormName() != "file" || part.FileName() == "" {
			part.Close()
			continue
		}
		up, err := c.ApiService.UploadFile(principal(ctx), ctx.Param("id"), part.FileName(), part)
		part.Close()
		if err != nil {
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				err = service.ErrFileTooLarge
			}
			serviceError(ctx, err)
			return
		}
		ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToUploadResponse(up)))
		return
	}
}

// GET /api/files/:id
func (c *Controller) HandleGetFile(ctx *gin.Context) {
	var p *service.Principal
	if ctx.GetString(middleware.CtxUserIDKey) != "" {
		pp := principal(ctx)
		p = &pp
	}
	up, path, err := c.ApiService.GetUploadFile(p, ctx.Param("id"))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	f, err := os.Open(path)
	if err != nil {
		serviceError(ctx, service.ErrNotFound)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		serviceError(ctx, err)
		return
	}

	disposition := "attachment"
	contentType := "application/octet-stream"
	if inlineMimeTypes[up.MimeType] {
		disposition = "inline"
		contentType = up.MimeType
	}
	h := ctx.Writer.Header()
	h.Set("Content-Type", contentType)
	if v := mime.FormatMediaType(disposition, map[string]string{"filename": up.Name}); v != "" {
		h.Set("Content-Disposition", v)
	} else {
		h.Set("Content-Disposition", disposition)
	}
	// 업로드된 파일 안의 스크립트(svg, html 등)가 실행되지 않게 한다
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox")
	// 권한이 바뀔 수 있으므로 매번 서버에 확인 (변경이 없으면 304)
	h.Set("Cache-Control", "private, no-cache")
	// Range 요청 지원 (영상 탐색)
	http.ServeContent(ctx.Writer, ctx.Request, "", info.ModTime(), f)
}
