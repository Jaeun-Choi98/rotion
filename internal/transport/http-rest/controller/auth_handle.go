package controller

import (
	"errors"
	"net/http"
	"rotion/internal/service"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/middleware"
	"rotion/internal/transport/http-rest/request"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

// POST /api/auth/login
// 실패 응답은 원인과 관계없이 401 로 통일한다. 같은 IP 에서 연속 5회 실패하면 1분간 429.
func (c *Controller) HandleLogin(ctx *gin.Context) {
	ip := ctx.ClientIP()
	if c.LoginLimiter.Locked(ip) {
		ctx.Error(httperr.TOO_MANY.Add(errors.New("too many login failures"), response.TOO_MANY_LOGIN))
		return
	}
	var req request.LoginRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	p, err := c.ApiService.Login(req.ID, req.Password)
	if errors.Is(err, service.ErrInvalidLogin) {
		c.LoginLimiter.Fail(ip)
	}
	if err != nil {
		serviceError(ctx, err)
		return
	}
	c.LoginLimiter.Reset(ip)

	token, err := c.Sessions.Create(p.ID, p.IsAdmin)
	if err != nil {
		ctx.Error(httperr.INNER_ERROR.Add(err, response.FAIL))
		return
	}
	c.setCookie(ctx, token, int(c.Sessions.TTL().Seconds()))
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToPrincipalResponse(p)))
}

// POST /api/auth/logout
func (c *Controller) HandleLogout(ctx *gin.Context) {
	c.Sessions.Delete(ctx.GetString(middleware.CtxSessionKey))
	c.setCookie(ctx, "", -1)
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// GET /api/auth/me
func (c *Controller) HandleMe(ctx *gin.Context) {
	p := principal(ctx)
	full, err := c.ApiService.GetPrincipal(p.ID, p.IsAdmin)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToPrincipalResponse(full)))
}

func (c *Controller) setCookie(ctx *gin.Context, value string, maxAge int) {
	http.SetCookie(ctx.Writer, &http.Cookie{
		Name:     middleware.SessionCookieName,
		Value:    value,
		MaxAge:   maxAge,
		Path:     "/",
		HttpOnly: true,
		Secure:   c.Config.CookieSecure,
		SameSite: http.SameSiteStrictMode,
	})
}
