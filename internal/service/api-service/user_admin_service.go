package service

import (
	"errors"
	"rotion/internal/infra/password"
	"rotion/internal/repository/entity"
	"rotion/internal/repository/repo"
	"rotion/internal/service"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jaeun-Choi98/modules/logger"
	"github.com/google/uuid"
)

// 사용자 관리 (관리자 전용). 컨트롤러의 AdminOnly 미들웨어와 별개로 서비스에서도 권한을 확인한다.
// 추가/삭제/재설정은 수행자, 대상 이름, 결과를 로그로 남긴다 (요청 본문은 남기지 않는다).

const maxUserNameLength = 50

func (a *APIService) ListUsers(p service.Principal) ([]entity.User, error) {
	if !p.IsAdmin {
		return nil, service.ErrForbidden
	}
	return a.Users.List()
}

func (a *APIService) logUserAction(p service.Principal, action, targetName string, err error) {
	if err != nil {
		logger.Infof("[Service] user %s failed (by: %s, target: %s, error: %v)", action, a.performerName(p), targetName, err)
		return
	}
	logger.Infof("[Service] user %s succeeded (by: %s, target: %s)", action, a.performerName(p), targetName)
}

func (a *APIService) performerName(p service.Principal) string {
	if p.IsAdmin {
		return a.Auth.Admin.Name
	}
	return p.ID
}

// AddUser 는 사용자를 추가한다. 기존 사용자나 관리자와 ID 가 겹치면 ErrDuplicateUser.
func (a *APIService) AddUser(p service.Principal, name, id, pw string) (entity.User, error) {
	if !p.IsAdmin {
		return entity.User{}, service.ErrForbidden
	}
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > maxUserNameLength || password.NormalizeID(id) == "" ||
		!password.ValidPassword(pw) {
		return entity.User{}, service.ErrInvalidInput
	}
	idHash := a.idHash(id)
	if password.EqualIDHash(idHash, a.Auth.Admin.IDHash) {
		a.logUserAction(p, "add", name, service.ErrDuplicateUser)
		return entity.User{}, service.ErrDuplicateUser
	}
	pwdHash, err := password.Hash(pw)
	if err != nil {
		return entity.User{}, err
	}
	user := entity.User{
		Name:      name,
		IDHash:    idHash,
		PwdHash:   pwdHash,
		ID:        uuid.NewString(),
		CreatedAt: time.Now(),
	}
	err = a.Users.Add(user)
	if errors.Is(err, repo.ErrDuplicate) {
		err = service.ErrDuplicateUser
	}
	a.logUserAction(p, "add", name, err)
	if err != nil {
		return entity.User{}, err
	}
	return user, nil
}

// findUserForAdmin 은 관리 대상 사용자를 찾는다. 관리자 계정이면 ErrForbidden.
func (a *APIService) findUserForAdmin(idHash string) (entity.User, error) {
	if password.EqualIDHash(idHash, a.Auth.Admin.IDHash) {
		return entity.User{}, service.ErrForbidden
	}
	u, err := a.Users.FindByIDHash(idHash)
	if errors.Is(err, repo.ErrNotFound) {
		return entity.User{}, service.ErrNotFound
	}
	return u, err
}

// DeleteUser 는 사용자를 삭제한다.
//   - 해당 사용자의 모든 세션을 즉시 끊는다
//   - 개인 워크스페이스의 문서는 영구 삭제
//   - 모든 팀에서 제외 (팀 워크스페이스에 작성한 문서는 팀에 남김)
func (a *APIService) DeleteUser(p service.Principal, idHash string) error {
	if !p.IsAdmin {
		return service.ErrForbidden
	}
	u, err := a.findUserForAdmin(idHash)
	if err != nil {
		return err
	}
	err = a.Users.Delete(idHash)
	if errors.Is(err, repo.ErrNotFound) {
		err = service.ErrNotFound
	}
	a.logUserAction(p, "delete", u.Name, err)
	if err != nil {
		return err
	}
	a.Sessions.DeleteUser(u.ID)
	userID := u.ID

	// 테이블 락을 중첩하지 않도록 팀 → 문서 순서로 하나씩 처리한다
	if err := a.Dao.WriteTeams(func(teams map[string]*entity.Team) (bool, error) {
		changed := false
		for _, t := range teams {
			if i := slices.Index(t.MemberIDs, userID); i >= 0 {
				t.MemberIDs = slices.Delete(t.MemberIDs, i, i+1)
				changed = true
			}
		}
		return changed, nil
	}); err != nil {
		return err
	}

	workspaceID := personalWorkspaceID(userID)
	var removed []string
	if err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		for id, d := range docs {
			if d.WorkspaceID == workspaceID {
				removed = append(removed, id)
				delete(docs, id)
			}
		}
		return len(removed) > 0, nil
	}); err != nil {
		return err
	}
	a.deleteContents(removed)
	logger.Infof("[Service] personal documents of deleted user removed (target: %s, documents: %d)", u.Name, len(removed))
	return nil
}

// ResetPassword 는 사용자의 비밀번호를 새 값으로 바꾸고 기존 로그인 세션을 모두 끊는다.
func (a *APIService) ResetPassword(p service.Principal, idHash, newPassword string) error {
	if !p.IsAdmin {
		return service.ErrForbidden
	}
	u, err := a.findUserForAdmin(idHash)
	if err != nil {
		return err
	}
	if !password.ValidPassword(newPassword) {
		return service.ErrInvalidInput
	}
	hash, err := password.Hash(newPassword)
	if err != nil {
		return err
	}
	err = a.Users.UpdatePassword(idHash, hash)
	if errors.Is(err, repo.ErrNotFound) {
		err = service.ErrNotFound
	}
	a.logUserAction(p, "password reset", u.Name, err)
	if err != nil {
		return err
	}
	a.Sessions.DeleteUser(u.ID)
	return nil
}
