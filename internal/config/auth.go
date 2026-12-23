package config

import (
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"rotion/internal/infra/password"
	"strings"
)

/**
 * 관리자 계정. 파일 저장소가 아닌 바이너리에 포함한다 (AUTH.md).
 *
 * internal/config/auth.json 을 go:embed 로 넣는다. 이 파일은 커밋하지 않으며 형식은 auth.example.json 을 따른다.
 * 생성: go run ./cmd/authgen   (ID 와 비밀번호를 표준 입력으로 받는다)
 *
 * 평문 ID/비밀번호는 넣지 않는다. idHash 는 HMAC-SHA256(idHashKey, 정규화한 ID), pwdHash 는 bcrypt.
 * idHashKey 는 운영 시작 후 바꾸지 않는다. 바꾸면 기존 user.json 의 모든 ID 를 찾을 수 없게 된다.
 */

//go:embed auth.json
var authJSON []byte

// AdminID 는 관리자 세션/작성자 표시에 쓰는 고정 식별자 (일반 사용자 id 는 uuid 라 겹치지 않음)
const AdminID = "admin"

// MinIDHashKeyBytes 는 idHashKey 의 최소 길이(바이트)
const MinIDHashKeyBytes = 32

type AuthConfig struct {
	IDHashKeyHex string     `json:"idHashKey"`
	Admin        AdminEntry `json:"admin"`

	IDHashKey []byte `json:"-"`
}

type AdminEntry struct {
	Name    string `json:"name"`
	IDHash  string `json:"idHash"`
	PwdHash string `json:"pwdHash"`
}

var idHashPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

// LoadAuth 는 임베딩한 auth.json 을 읽고 검증한다. 비어 있거나 예시 값 그대로면 오류를 돌려준다.
func LoadAuth() (*AuthConfig, error) {
	return ParseAuth(authJSON)
}

func ParseAuth(data []byte) (*AuthConfig, error) {
	if len(strings.TrimSpace(string(data))) == 0 {
		return nil, errors.New("[AUTH] auth.json is empty; run 'go run ./cmd/authgen' and rebuild")
	}
	var a AuthConfig
	if err := json.Unmarshal(data, &a); err != nil {
		return nil, fmt.Errorf("[AUTH] failed to parse auth.json: %w", err)
	}
	if strings.Contains(string(data), "<") {
		return nil, errors.New("[AUTH] auth.json still has example values; run 'go run ./cmd/authgen' and rebuild")
	}
	key, err := hex.DecodeString(a.IDHashKeyHex)
	if err != nil || len(key) < MinIDHashKeyBytes {
		return nil, fmt.Errorf("[AUTH] auth.json idHashKey must be hex of %d bytes or more", MinIDHashKeyBytes)
	}
	a.IDHashKey = key
	a.Admin.Name = strings.TrimSpace(a.Admin.Name)
	if a.Admin.Name == "" {
		return nil, errors.New("[AUTH] auth.json admin.name is empty")
	}
	if !idHashPattern.MatchString(a.Admin.IDHash) {
		return nil, errors.New("[AUTH] auth.json admin.idHash must be 64 lowercase hex characters")
	}
	if !password.IsBcrypt(a.Admin.PwdHash) {
		return nil, errors.New("[AUTH] auth.json admin.pwdHash must be a bcrypt hash")
	}
	return &a, nil
}
