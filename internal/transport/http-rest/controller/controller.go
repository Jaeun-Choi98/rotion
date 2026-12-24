package controller

import (
	"errors"
	"rotion/internal/config"
	"rotion/internal/infra/cache"
	"rotion/internal/service"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/middleware"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

const apiPrefix = "/api"

type Controller struct {
	Router       *gin.Engine
	ApiService   service.APIServcieInterface
	Config       *config.Configuration
	Sessions     *cache.SessionStore
	LoginLimiter *cache.LoginLimiter
}

func NewController(router *gin.Engine, apiService service.APIServcieInterface, config *config.Configuration,
	sessions *cache.SessionStore, limiter *cache.LoginLimiter) *Controller {
	controller := &Controller{
		Router:       router,
		ApiService:   apiService,
		Config:       config,
		Sessions:     sessions,
		LoginLimiter: limiter,
	}
	controller.RoutePath()
	return controller
}

func (c *Controller) RoutePath() {
	// 로그인 실패 제한이 IP 기준이므로 X-Forwarded-For 를 믿지 않고 접속한 주소를 쓴다
	_ = c.Router.SetTrustedProxies(nil)
	c.Router.Use(middleware.LogMiddleware())
	c.Router.Use(gin.Recovery())
	c.Router.Use(middleware.ErrorMiddleware())
	c.Router.Use(middleware.NewCORSMiddleware(c.Config.Cors, true))

	api := c.Router.Group(apiPrefix)
	authRequired := middleware.SessionMiddleware(c.Sessions, c.Config.CookieName)

	auth := api.Group("/auth")
	auth.POST("/login", c.HandleLogin)
	auth.POST("/logout", authRequired, c.HandleLogout)
	auth.GET("/me", authRequired, c.HandleMe)

	// 사용자 관리 (관리자 전용). 사용자는 idHash 로 지정한다.
	users := api.Group("/users")
	users.Use(authRequired, middleware.AdminOnly())
	users.GET("", c.HandleListUsers)
	users.POST("", c.HandleAddUser)
	users.DELETE("/:idHash", c.HandleDeleteUser)
	users.PUT("/:idHash/password", c.HandleResetPassword)

	api.GET("/workspaces", authRequired, c.HandleListWorkspaces)

	docs := api.Group("/documents")
	docs.Use(authRequired)
	docs.GET("", c.HandleListChildren)
	docs.GET("/search", c.HandleSearch)
	docs.GET("/trash", c.HandleListTrash)
	docs.POST("", c.HandleCreateDocument)
	docs.GET("/:id", c.HandleGetDocument)
	docs.PATCH("/:id", c.HandleUpdateDocument)
	docs.POST("/:id/move", c.HandleMoveDocument)
	docs.POST("/:id/copy", c.HandleCopyDocument)
	docs.POST("/:id/archive", c.HandleArchiveDocument)
	docs.POST("/:id/restore", c.HandleRestoreDocument)
	docs.DELETE("/:id", c.HandleRemoveDocument)
	docs.POST("/:id/files", c.HandleUploadFile)

	// 첨부 파일: 로그인 사용자는 워크스페이스 권한, 비로그인은 게시된 문서의 파일만
	api.GET("/files/:id", middleware.OptionalSessionMiddleware(c.Sessions, c.Config.CookieName), c.HandleGetFile)

	// 관리자 전용
	admin := api.Group("/admin")
	admin.Use(authRequired, middleware.AdminOnly())
	admin.GET("/teams", c.HandleListTeams)
	admin.POST("/teams", c.HandleCreateTeam)
	admin.PATCH("/teams/:id", c.HandleUpdateTeam)
	admin.DELETE("/teams/:id", c.HandleDeleteTeam)
	admin.GET("/uploads/unused", c.HandleListUnusedUploads)
	admin.POST("/uploads/cleanup", c.HandleCleanupUploads)

	// 공개 게시 문서 (인증 없음)
	api.GET("/public/documents/:id", c.HandleGetPublishedDocument)

	// 웹서버: 위 라우트에 없는 요청은 SPA 가 처리
	c.Router.Use(middleware.SpaHandlerRoot(c.Config.BuildDir, "index.html", apiPrefix))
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
	case errors.Is(err, service.ErrForbidden):
		ctx.Error(httperr.FORBIDDEN.Add(err, response.FORBIDDEN))
	case errors.Is(err, service.ErrArchivedDocument):
		ctx.Error(httperr.CONFLICT.Add(err, response.ARCHIVED_DOCUMENT))
	case errors.Is(err, service.ErrFileTooLarge):
		ctx.Error(httperr.TOO_LARGE.Add(err, response.FILE_TOO_LARGE))
	case errors.Is(err, service.ErrVersionConflict):
		ctx.Error(httperr.CONFLICT.Add(err, response.VERSION_CONFLICT))
	case errors.Is(err, service.ErrDuplicateUser):
		ctx.Error(httperr.CONFLICT.Add(err, response.DUPLICATE_USER))
	case errors.Is(err, service.ErrDuplicateTeam):
		ctx.Error(httperr.CONFLICT.Add(err, response.DUPLICATE_TEAM))
	case errors.Is(err, service.ErrInvalidLogin):
		ctx.Error(httperr.UNAUTHORIZED.Add(err, response.INVALID_LOGIN))
	default:
		ctx.Error(httperr.INNER_ERROR.Add(err, response.FAIL))
	}
}

// principal 은 세션 미들웨어가 저장한 요청자 정보를 돌려준다.
func principal(ctx *gin.Context) service.Principal {
	return service.Principal{
		ID:      ctx.GetString(middleware.CtxUserIDKey),
		IsAdmin: ctx.GetBool(middleware.CtxIsAdminKey),
	}
}
