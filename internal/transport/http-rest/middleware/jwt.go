package middleware

import (
	"errors"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/http-utils/jwt"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

const (
	JwtCookieName = "jwt"
	CtxUserIDKey  = "userId"
	CtxIsAdminKey = "isAdmin"
)

// SessionValidator 는 서명이 유효한 토큰이 아직 쓸 수 있는 세션인지 확인한다 (삭제된 사용자, 비밀번호 초기화 등).
type SessionValidator func(claims *jwt.CustomClaims) bool

// JWTMiddleware 는 jwt 쿠키를 검증하고 사용자 id/관리자 여부를 컨텍스트에 저장한다.
func JWTMiddleware(secret string, validate SessionValidator) gin.HandlerFunc {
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
		if !validate(claims) {
			ctx.Error(httperr.UNAUTHORIZED.Add(errors.New("session is no longer valid"), response.INVALID_TOKEN))
			ctx.Abort()
			return
		}
		ctx.Set(CtxUserIDKey, claims.UserID)
		ctx.Set(CtxIsAdminKey, claims.IsAdmin)
		ctx.Next()
	}
}

// OptionalJWTMiddleware 는 유효한 jwt 쿠키가 있을 때만 사용자 정보를 컨텍스트에 저장한다.
// 쿠키가 없거나 유효하지 않아도 요청을 막지 않는다 (공개 리소스와 로그인 리소스를 함께 처리하는 경로용).
func OptionalJWTMiddleware(secret string, validate SessionValidator) gin.HandlerFunc {
	return func(ctx *gin.Context) {
		if cookie, err := ctx.Request.Cookie(JwtCookieName); err == nil && cookie.Value != "" {
			if claims, err := jwt.VaildJwtHS256(cookie.Value, secret); err == nil && validate(claims) {
				ctx.Set(CtxUserIDKey, claims.UserID)
				ctx.Set(CtxIsAdminKey, claims.IsAdmin)
			}
		}
		ctx.Next()
	}
}

// AdminOnly 는 JWTMiddleware 뒤에 두어 관리자 토큰만 통과시킨다.
func AdminOnly() gin.HandlerFunc {
	return func(ctx *gin.Context) {
		if !ctx.GetBool(CtxIsAdminKey) {
			ctx.Error(httperr.FORBIDDEN.Add(errors.New("admin only"), response.FORBIDDEN))
			ctx.Abort()
			return
		}
		ctx.Next()
	}
}
