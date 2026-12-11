package service

import (
	"regexp"
	"rotion/internal/config"
	"rotion/internal/db/entity"
	"rotion/internal/infra/password"
	"rotion/internal/service"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

var usernamePattern = regexp.MustCompile(`^[a-zA-Z0-9_.-]{3,32}$`)

func adminEnabled() bool {
	return config.AdminPasswordHash != "" && password.IsValidHash(config.AdminPasswordHash)
}

func isAdminUsername(username string) bool {
	return strings.EqualFold(username, config.AdminUsername)
}

func adminPrincipal() service.Principal {
	return service.Principal{ID: config.AdminID, Username: config.AdminUsername, Name: "관리자", IsAdmin: true}
}

func userPrincipal(u *entity.User) service.Principal {
	return service.Principal{ID: u.ID, Username: u.Username, Name: u.Name, SessionVersion: u.SessionVersion}
}

func (a *APIService) Signup(username, name, pw string) (service.Principal, error) {
	username = strings.TrimSpace(username)
	name = strings.TrimSpace(name)
	if !usernamePattern.MatchString(username) || name == "" || utf8.RuneCountInString(name) > 50 ||
		!validPassword(pw) {
		return service.Principal{}, service.ErrInvalidInput
	}
	// 관리자 아이디는 일반 가입에 쓸 수 없다
	if isAdminUsername(username) {
		return service.Principal{}, service.ErrDuplicateUser
	}

	hash, err := password.Hash(pw)
	if err != nil {
		return service.Principal{}, err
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
		return service.Principal{}, err
	}
	return userPrincipal(user), nil
}

func (a *APIService) Login(username, pw string) (service.Principal, error) {
	username = strings.TrimSpace(username)

	if isAdminUsername(username) {
		if adminEnabled() && password.Verify(config.AdminPasswordHash, pw) {
			return adminPrincipal(), nil
		}
		return service.Principal{}, service.ErrInvalidLogin
	}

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
	if found == nil || !password.Verify(found.PasswordHash, pw) {
		return service.Principal{}, service.ErrInvalidLogin
	}
	return userPrincipal(found), nil
}

func validPassword(pw string) bool {
	return len(pw) >= 8 && len(pw) <= 128
}

func (a *APIService) ValidateSession(id string, isAdmin bool, sessionVersion int) bool {
	if isAdmin {
		return id == config.AdminID && adminEnabled()
	}
	valid := false
	a.Dao.ReadUsers(func(users map[string]*entity.User) {
		if u, ok := users[id]; ok {
			valid = u.SessionVersion == sessionVersion
		}
	})
	return valid
}

// GetPrincipal 은 토큰의 id/권한으로 현재 사용자 정보를 돌려준다.
func (a *APIService) GetPrincipal(id string, isAdmin bool) (service.Principal, error) {
	if isAdmin {
		if id != config.AdminID || !adminEnabled() {
			return service.Principal{}, service.ErrNotFound
		}
		return adminPrincipal(), nil
	}
	var found *entity.User
	a.Dao.ReadUsers(func(users map[string]*entity.User) {
		if u, ok := users[id]; ok {
			copied := *u
			found = &copied
		}
	})
	if found == nil {
		return service.Principal{}, service.ErrNotFound
	}
	return userPrincipal(found), nil
}
