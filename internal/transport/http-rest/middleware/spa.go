package middleware

import (
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
)

/**
 * Gin을 사용한 spa 구현, gin은 미들웨어를 통해 url을 검증하고 서비스를 제공.
 * 확장자가 없는 경로(클라이언트 라우팅 경로)는 index.html 로 fallback 한다.
 * apiPrefix 로 시작하는 경로는 fallback 하지 않고 404 를 돌려준다.
 */
func SpaHandlerRoot(staticPath, indexPath, apiPrefix string) gin.HandlerFunc {

	return func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}

		url := c.Request.URL.Path
		if url == apiPrefix || strings.HasPrefix(url, apiPrefix+"/") {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}

		ext := filepath.Ext(url)

		// 1. 민감한 확장자 차단
		blockedExt := map[string]bool{
			".git": true,
			".ini": true,
			".txt": true,
		}
		if blockedExt[ext] {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}

		// 2. 경로 정리 및 탐색 방지
		cleanPath := filepath.Clean(url)
		absPath := filepath.Join(staticPath, cleanPath)

		_, err := os.Stat(absPath)
		if err != nil {
			if !errors.Is(err, fs.ErrNotExist) {
				http.Error(c.Writer, err.Error(), http.StatusInternalServerError)
				c.Abort()
				return
			}
			// 파일이 없고 확장자도 없으면 클라이언트 라우팅 경로로 보고 index.html 을 준다
			if ext == "" {
				c.Header("Cache-Control", "no-cache")
				http.ServeFile(c.Writer, c.Request, filepath.Join(staticPath, indexPath))
				c.Abort()
				return
			}
			c.AbortWithStatus(http.StatusNotFound)
			return
		}

		if cleanPath == "/" || cleanPath == "/"+indexPath {
			c.Header("Cache-Control", "no-cache")
		}
		http.FileServer(http.Dir(staticPath)).ServeHTTP(c.Writer, c.Request)
		c.Abort()
	}
}
