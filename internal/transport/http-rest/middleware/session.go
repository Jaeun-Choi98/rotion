package middleware

import (
	"errors"
	"rotion/internal/infra/cache"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

const (
	CtxUserIDKey  = "userId"
	CtxIsAdminKey = "isAdmin"
	CtxSessionKey = "sessionToken"
)

func sessionFromCookie(ctx *gin.Context, store *cache.SessionStore, cookieName string) (string, cache.Session, bool) {
	cookie, err := ctx.Request.Cookie(cookieName)
	if err != nil || cookie.Value == "" {
		return "", cache.Session{}, false
	}
	sess, ok := store.Get(cookie.Value)
	return cookie.Value, sess, ok
}

// SessionMiddleware 는 세션 쿠키를 확인하고 사용자 id/관리자 여부를 컨텍스트에 저장한다. 없거나 만료되면 401.
func SessionMiddleware(store *cache.SessionStore, cookieName string) gin.HandlerFunc {
	return func(ctx *gin.Context) {
		token, sess, ok := sessionFromCookie(ctx, store, cookieName)
		if !ok {
			ctx.Error(httperr.UNAUTHORIZED.Add(errors.New("no valid session"), response.INVALID_TOKEN))
			ctx.Abort()
			return
		}
		ctx.Set(CtxUserIDKey, sess.UserID)
		ctx.Set(CtxIsAdminKey, sess.IsAdmin)
		ctx.Set(CtxSessionKey, token)
		ctx.Next()
	}
}

// OptionalSessionMiddleware 는 유효한 세션이 있을 때만 사용자 정보를 컨텍스트에 저장한다.
// 세션이 없어도 요청을 막지 않는다 (공개 게시 문서와 로그인 리소스를 함께 처리하는 경로용).
func OptionalSessionMiddleware(store *cache.SessionStore, cookieName string) gin.HandlerFunc {
	return func(ctx *gin.Context) {
		if token, sess, ok := sessionFromCookie(ctx, store, cookieName); ok {
			ctx.Set(CtxUserIDKey, sess.UserID)
			ctx.Set(CtxIsAdminKey, sess.IsAdmin)
			ctx.Set(CtxSessionKey, token)
		}
		ctx.Next()
	}
}

// AdminOnly 는 SessionMiddleware 뒤에 두어 관리자 세션만 통과시킨다.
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
