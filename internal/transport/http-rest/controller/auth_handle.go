package controller

import (
	"net/http"
	"rotion/internal/service"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/http-utils/jwt"
	"rotion/internal/transport/http-rest/middleware"
	"rotion/internal/transport/http-rest/request"
	"rotion/internal/transport/http-rest/response"
	"time"

	"github.com/gin-gonic/gin"
)

func (c *Controller) HandleSignup(ctx *gin.Context) {
	var req request.SignupRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	p, err := c.ApiService.Signup(req.Username, req.Name, req.Password)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	c.issueToken(ctx, p)
}

func (c *Controller) HandleLogin(ctx *gin.Context) {
	var req request.LoginRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	p, err := c.ApiService.Login(req.Username, req.Password)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	c.issueToken(ctx, p)
}

func (c *Controller) HandleLogout(ctx *gin.Context) {
	c.setCookie(ctx, "", -1)
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// HandleMe 는 현재 로그인 사용자를 돌려준다. 로그인 상태가 아니면 data 가 null 이다.
// (세션 확인용이라 비로그인을 에러로 취급하지 않는다)
func (c *Controller) HandleMe(ctx *gin.Context) {
	cookie, err := ctx.Request.Cookie(middleware.JwtCookieName)
	if err != nil || cookie.Value == "" {
		ctx.JSON(http.StatusOK, response.SUCCESS)
		return
	}
	claims, err := jwt.VaildJwtHS256(cookie.Value, c.Config.JwtSecret)
	if err != nil {
		ctx.JSON(http.StatusOK, response.SUCCESS)
		return
	}
	if !c.validateSession(claims) {
		ctx.JSON(http.StatusOK, response.SUCCESS)
		return
	}
	p, err := c.ApiService.GetPrincipal(claims.UserID, claims.IsAdmin)
	if err != nil {
		ctx.JSON(http.StatusOK, response.SUCCESS)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToPrincipalResponse(p)))
}

func (c *Controller) issueToken(ctx *gin.Context, p service.Principal) {
	expire := time.Duration(c.Config.JwtExpireMinutes) * time.Minute
	token, err := jwt.NewJwtHS256(p.ID, p.IsAdmin, p.SessionVersion, c.Config.JwtSecret, expire)
	if err != nil {
		ctx.Error(httperr.INNER_ERROR.Add(err, response.FAIL))
		return
	}
	c.setCookie(ctx, token, int(expire.Seconds()))
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToPrincipalResponse(p)))
}

func (c *Controller) setCookie(ctx *gin.Context, value string, maxAge int) {
	http.SetCookie(ctx.Writer, &http.Cookie{
		Name:     middleware.JwtCookieName,
		Value:    value,
		MaxAge:   maxAge,
		Path:     "/",
		HttpOnly: true,
		Secure:   c.Config.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}
