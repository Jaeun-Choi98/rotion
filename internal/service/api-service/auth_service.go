package service

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"regexp"
	"rotion/internal/db/entity"
	"rotion/internal/service"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

// 비밀번호 해시는 표준 라이브러리(crypto/pbkdf2, Go 1.24+)만 사용한다.
const (
	pbkdf2Iter    = 210000
	pbkdf2KeyLen  = 32
	pbkdf2SaltLen = 16
)

var usernamePattern = regexp.MustCompile(`^[a-zA-Z0-9_.-]{3,32}$`)

func (a *APIService) Signup(username, name, password string) (*entity.User, error) {
	username = strings.TrimSpace(username)
	name = strings.TrimSpace(name)
	if !usernamePattern.MatchString(username) || name == "" || utf8.RuneCountInString(name) > 50 ||
		len(password) < 8 || len(password) > 128 {
		return nil, service.ErrInvalidInput
	}

	hash, err := hashPassword(password)
	if err != nil {
		return nil, err
	}

	user := &entity.User{
		ID:           uuid.NewString(),
		Username:     username,
		Name:         name,
		PasswordHash: hash,
		CreatedAt:    time.Now(),
	}

	err = a.Dao.WriteUsers(func(users map[string]*entity.User) (bool, error) {
		for _, u := range users {
			if strings.EqualFold(u.Username, username) {
				return false, service.ErrDuplicateUser
			}
		}
		users[user.ID] = user
		return true, nil
	})
	if err != nil {
		return nil, err
	}
	copied := *user
	return &copied, nil
}

func (a *APIService) Login(username, password string) (*entity.User, error) {
	username = strings.TrimSpace(username)
	var found *entity.User
	a.Dao.ReadUsers(func(users map[string]*entity.User) {
		for _, u := range users {
			if strings.EqualFold(u.Username, username) {
				copied := *u
				found = &copied
				return
			}
		}
	})
	if found == nil || !verifyPassword(found.PasswordHash, password) {
		return nil, service.ErrInvalidLogin
	}
	return found, nil
}

func (a *APIService) GetUser(userID string) (*entity.User, error) {
	var found *entity.User
	a.Dao.ReadUsers(func(users map[string]*entity.User) {
		if u, ok := users[userID]; ok {
			copied := *u
			found = &copied
		}
	})
	if found == nil {
		return nil, service.ErrNotFound
	}
	return found, nil
}

// 저장 형식: pbkdf2-sha256$반복횟수$salt(base64)$hash(base64)
func hashPassword(password string) (string, error) {
	salt := make([]byte, pbkdf2SaltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, pbkdf2Iter, pbkdf2KeyLen)
	if err != nil {
		return "", err
	}
	enc := base64.RawStdEncoding
	return fmt.Sprintf("pbkdf2-sha256$%d$%s$%s", pbkdf2Iter, enc.EncodeToString(salt), enc.EncodeToString(key)), nil
}

func verifyPassword(stored, password string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != "pbkdf2-sha256" {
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
	if err != nil {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, password, salt, iter, len(want))
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(got, want) == 1
}
