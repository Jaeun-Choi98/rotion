// Package password 는 로그인 ID 해시와 비밀번호 해시 생성/검증을 담당한다.
//
//   - ID: HMAC-SHA256(idHashKey, 정규화한 ID), hex 소문자. 같은 입력이 항상 같은 값이어야 조회할 수 있다.
//   - 비밀번호: bcrypt cost 12. 정규화하지 않고 입력 그대로 쓴다.
package password

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"sync"

	"golang.org/x/crypto/bcrypt"
)

const (
	Cost = 12
	// 비밀번호 길이 제한(바이트). bcrypt 는 72바이트까지만 처리한다 (한글은 한 글자가 3바이트).
	MinBytes = 8
	MaxBytes = 72
)

// NormalizeID 는 로그인 ID 를 앞뒤 공백 제거 후 소문자로 바꾼다. 로그인, 사용자 추가, 관리자 해시 생성이 모두 이 함수를 쓴다.
func NormalizeID(id string) string {
	return strings.ToLower(strings.TrimSpace(id))
}

// HashID 는 정규화한 ID 의 HMAC-SHA256 값을 hex 소문자로 돌려준다.
func HashID(key []byte, id string) string {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(NormalizeID(id)))
	return hex.EncodeToString(mac.Sum(nil))
}

// EqualIDHash 는 두 ID 해시를 상수 시간으로 비교한다.
func EqualIDHash(a, b string) bool {
	return hmac.Equal([]byte(a), []byte(b))
}

// ValidPassword 는 비밀번호 길이(8자 이상, 72바이트 이하)를 확인한다.
func ValidPassword(pw string) bool {
	return len(pw) >= MinBytes && len(pw) <= MaxBytes
}

// Hash 는 bcrypt 해시를 돌려준다.
func Hash(pw string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(pw), Cost)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// Verify 는 저장된 해시와 비밀번호가 일치하는지 확인한다.
// legacy 는 이전 형식(PBKDF2) 해시로 확인했다는 뜻이며, 호출한 쪽에서 bcrypt 로 다시 저장해야 한다.
func Verify(stored, pw string) (ok bool, legacy bool) {
	if isLegacyHash(stored) {
		return verifyLegacy(stored, pw), true
	}
	return bcrypt.CompareHashAndPassword([]byte(stored), []byte(pw)) == nil, false
}

// IsValidHash 는 bcrypt 또는 이전 형식 해시인지 확인한다.
func IsValidHash(stored string) bool {
	return IsBcrypt(stored) || isLegacyHash(stored)
}

// IsBcrypt 는 bcrypt 해시인지 확인한다.
func IsBcrypt(stored string) bool {
	_, err := bcrypt.Cost([]byte(stored))
	return err == nil
}

var (
	dummyOnce sync.Once
	dummyHash []byte
)

// VerifyDummy 는 없는 계정으로 로그인할 때 응답 시간 차이를 줄이기 위해 더미 해시와 비교한다.
func VerifyDummy(pw string) {
	dummyOnce.Do(func() {
		dummyHash, _ = bcrypt.GenerateFromPassword([]byte("rotion-dummy-password"), Cost)
	})
	_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(pw))
}
