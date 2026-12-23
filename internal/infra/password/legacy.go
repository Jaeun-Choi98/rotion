package password

// 이전 버전의 비밀번호 해시(PBKDF2-SHA256). 이전 CLI 로 옮긴 사용자 계정에만 남아 있으며,
// 로그인에 성공하면 bcrypt 로 다시 저장된다. 새 해시는 만들지 않는다.

import (
	"crypto/pbkdf2"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"strconv"
	"strings"
)

const legacyScheme = "pbkdf2-sha256"

// verifyLegacy 는 "pbkdf2-sha256$반복횟수$salt(base64)$hash(base64)" 형식의 해시를 상수 시간 비교로 확인한다.
func verifyLegacy(stored, password string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != legacyScheme {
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

// isLegacyHash 는 문자열이 verifyLegacy 가 해석할 수 있는 형식인지 확인한다.
func isLegacyHash(stored string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != legacyScheme {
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
