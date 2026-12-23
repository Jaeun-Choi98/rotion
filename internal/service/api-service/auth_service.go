package service

import (
	"errors"
	"rotion/internal/config"
	"rotion/internal/infra/password"
	"rotion/internal/repository/entity"
	"rotion/internal/repository/repo"
	"rotion/internal/service"
)

func (a *APIService) adminPrincipal() service.Principal {
	return service.Principal{ID: config.AdminID, Name: a.Auth.Admin.Name, IsAdmin: true}
}

func userPrincipal(u entity.User) service.Principal {
	return service.Principal{ID: u.ID, Name: u.Name}
}

func (a *APIService) idHash(id string) string {
	return password.HashID(a.Auth.IDHashKey, id)
}

// Login 은 관리자 계정을 먼저 확인하고, 아니면 사용자 저장소에서 찾는다.
// 계정이 없어도 더미 해시와 비교해 응답 시간 차이를 줄인다. 실패 원인은 구분하지 않는다.
func (a *APIService) Login(id, pw string) (service.Principal, error) {
	idHash := a.idHash(id)

	if password.EqualIDHash(idHash, a.Auth.Admin.IDHash) {
		if password.Verify(a.Auth.Admin.PwdHash, pw) {
			return a.adminPrincipal(), nil
		}
		return service.Principal{}, service.ErrInvalidLogin
	}

	u, err := a.Users.FindByIDHash(idHash)
	if errors.Is(err, repo.ErrNotFound) {
		password.VerifyDummy(pw)
		return service.Principal{}, service.ErrInvalidLogin
	}
	if err != nil {
		return service.Principal{}, err
	}
	if !password.Verify(u.PwdHash, pw) {
		return service.Principal{}, service.ErrInvalidLogin
	}
	return userPrincipal(u), nil
}

// GetPrincipal 은 세션의 id/권한으로 현재 사용자 정보를 돌려준다.
func (a *APIService) GetPrincipal(id string, isAdmin bool) (service.Principal, error) {
	if isAdmin {
		if id != config.AdminID {
			return service.Principal{}, service.ErrNotFound
		}
		return a.adminPrincipal(), nil
	}
	u, err := a.Users.FindByID(id)
	if errors.Is(err, repo.ErrNotFound) {
		return service.Principal{}, service.ErrNotFound
	}
	if err != nil {
		return service.Principal{}, err
	}
	return userPrincipal(u), nil
}
