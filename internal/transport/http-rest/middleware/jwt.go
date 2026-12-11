package middleware

import (
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/http-utils/jwt"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

const (
	JwtCookieName = "jwt"
	CtxUserIDKey  = "userId"
)

// JWTMiddleware 는 jwt 쿠키를 검증하고 사용자 id 를 컨텍스트에 저장한다.
func JWTMiddleware(secret string) gin.HandlerFunc {
	return func(ctx *gin.Context) {
		cookie, err := ctx.Request.Cookie(JwtCookieName)
		if err != nil || cookie.Value == "" {
			ctx.Error(httperr.UNAUTHORIZED.Add(err, response.INVALID_TOKEN))
			ctx.Abort()
			return
		}
		claims, err := jwt.VaildJwtHS256(cookie.Value, secret)
		if err != nil {
			ctx.Error(httperr.UNAUTHORIZED.Add(err, response.INVALID_TOKEN))
			ctx.Abort()
			return
		}
		ctx.Set(CtxUserIDKey, claims.UserID)
		ctx.Next()
	}
}
