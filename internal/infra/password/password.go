// Package password 는 비밀번호 해시 생성/검증을 담당한다.
// 표준 라이브러리(crypto/pbkdf2, Go 1.24+)만 사용한다.
package password

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strconv"
	"strings"
)

const (
	iterations = 210000
	keyLen     = 32
	saltLen    = 16
	scheme     = "pbkdf2-sha256"
)

// Hash 는 "pbkdf2-sha256$반복횟수$salt(base64)$hash(base64)" 형식의 문자열을 돌려준다.
func Hash(password string) (string, error) {
	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, iterations, keyLen)
	if err != nil {
		return "", err
	}
	enc := base64.RawStdEncoding
	return fmt.Sprintf("%s$%d$%s$%s", scheme, iterations, enc.EncodeToString(salt), enc.EncodeToString(key)), nil
}

// Verify 는 저장된 해시와 비밀번호가 일치하는지 상수 시간 비교로 확인한다.
func Verify(stored, password string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != scheme {
		return false
	}
	iter, err := strconv.Atoi(parts[1])
	if err != nil || iter <= 0 {
		return false
	}
	enc := base64.RawStdEncoding
	salt, err := enc.DecodeString(parts[2])
	if err != nil {
		return false
	}
	want, err := enc.DecodeString(parts[3])
	if err != nil || len(want) == 0 {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, password, salt, iter, len(want))
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(got, want) == 1
}

// IsValidHash 는 문자열이 Verify 가 해석할 수 있는 형식인지 확인한다.
func IsValidHash(stored string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != scheme {
		return false
	}
	if n, err := strconv.Atoi(parts[1]); err != nil || n <= 0 {
		return false
	}
	enc := base64.RawStdEncoding
	_, err1 := enc.DecodeString(parts[2])
	_, err2 := enc.DecodeString(parts[3])
	return err1 == nil && err2 == nil
}
