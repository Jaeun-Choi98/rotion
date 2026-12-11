package jwt

import (
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type CustomClaims struct {
	UserID  string `json:"uid"`
	IsAdmin bool   `json:"adm,omitempty"`
	// 사용자 세션 버전 (비밀번호 초기화 시 서버 값이 증가해 기존 토큰이 무효가 됨)
	SessionVersion int `json:"sv,omitempty"`
	jwt.RegisteredClaims
}

func NewJwtHS256(userID string, isAdmin bool, sessionVersion int, secret string, expire time.Duration) (string, error) {
	newClaims := CustomClaims{
		UserID:         userID,
		IsAdmin:        isAdmin,
		SessionVersion: sessionVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   userID,
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(expire)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, newClaims)
	return token.SignedString([]byte(secret))
}

func VaildJwtHS256(tokenStr string, secret string) (*CustomClaims, error) {
	token, err := jwt.ParseWithClaims(tokenStr, &CustomClaims{}, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("invaild token method")
		}
		return []byte(secret), nil
	})

	if err != nil || !token.Valid {
		return nil, fmt.Errorf("invalid token: %v", err)
	}

	claims, ok := token.Claims.(*CustomClaims)
	if !ok || claims.UserID == "" {
		return nil, jwt.ErrInvalidKeyType
	}

	return claims, nil
}
