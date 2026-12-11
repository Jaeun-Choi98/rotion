package controller

import (
	"errors"
	"rotion/internal/config"
	"rotion/internal/service"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/middleware"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

const apiPrefix = "/api"

type Controller struct {
	Router     *gin.Engine
	ApiService service.APIServcieInterface
	Config     *config.Configuration
}

func NewController(router *gin.Engine, apiService service.APIServcieInterface, config *config.Configuration) *Controller {
	controller := &Controller{
		Router:     router,
		ApiService: apiService,
		Config:     config,
	}
	controller.RoutePath()
	return controller
}

func (c *Controller) RoutePath() {
	c.Router.Use(middleware.LogMiddleware())
	c.Router.Use(gin.Recovery())
	c.Router.Use(middleware.ErrorMiddleware())
	c.Router.Use(middleware.NewCORSMiddleware(c.Config.Cors, true))

	api := c.Router.Group(apiPrefix)

	auth := api.Group("/auth")
	auth.POST("/signup", c.HandleSignup)
	auth.POST("/login", c.HandleLogin)
	auth.POST("/logout", c.HandleLogout)
	auth.GET("/me", c.HandleMe)

	docs := api.Group("/documents")
	docs.Use(middleware.JWTMiddleware(c.Config.JwtSecret))
	docs.GET("", c.HandleListChildren)
	docs.GET("/search", c.HandleSearch)
	docs.GET("/trash", c.HandleListTrash)
	docs.POST("", c.HandleCreateDocument)
	docs.GET("/:id", c.HandleGetDocument)
	docs.PATCH("/:id", c.HandleUpdateDocument)
	docs.POST("/:id/archive", c.HandleArchiveDocument)
	docs.POST("/:id/restore", c.HandleRestoreDocument)
	docs.DELETE("/:id", c.HandleRemoveDocument)

	// 공개 게시 문서 (인증 없음)
	api.GET("/public/documents/:id", c.HandleGetPublishedDocument)

	// 웹서버: 위 라우트에 없는 요청은 SPA 가 처리
	c.Router.Use(middleware.SpaHandlerRoot("build", "index.html", apiPrefix))
}

func (c *Controller) Close() error {
	return c.ApiService.Close()
}

// serviceError 는 서비스 에러를 http 에러로 변환해 에러 미들웨어에 넘긴다.
func serviceError(ctx *gin.Context, err error) {
	switch {
	case errors.Is(err, service.ErrInvalidInput):
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
	case errors.Is(err, service.ErrNotFound):
		ctx.Error(httperr.NOT_FOUND.Add(err, response.NOT_FOUND))
	case errors.Is(err, service.ErrArchivedDocument):
		ctx.Error(httperr.CONFLICT.Add(err, response.ARCHIVED_DOCUMENT))
	case errors.Is(err, service.ErrDuplicateUser):
		ctx.Error(httperr.CONFLICT.Add(err, response.DUPLICATE_USER))
	case errors.Is(err, service.ErrInvalidLogin):
		ctx.Error(httperr.UNAUTHORIZED.Add(err, response.INVALID_LOGIN))
	default:
		ctx.Error(httperr.INNER_ERROR.Add(err, response.FAIL))
	}
}

func userID(ctx *gin.Context) string {
	return ctx.GetString(middleware.CtxUserIDKey)
}
