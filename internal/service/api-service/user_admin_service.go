package service

import (
	"rotion/internal/db/entity"
	"rotion/internal/infra/password"
	"rotion/internal/service"
	"slices"

	"github.com/Jaeun-Choi98/modules/logger"
)

// DeleteUser 는 사용자를 삭제한다. (관리자 전용)
//   - 개인 워크스페이스의 문서는 영구 삭제
//   - 모든 팀에서 제외 (팀 워크스페이스에 작성한 문서는 팀에 남김)
//   - 기존 로그인 세션은 ValidateSession 에서 사용자가 없으므로 즉시 무효
func (a *APIService) DeleteUser(p service.Principal, userID string) error {
	if !p.IsAdmin {
		return service.ErrForbidden
	}
	err := a.Dao.WriteUsers(func(users map[string]*entity.User) (bool, error) {
		if _, ok := users[userID]; !ok {
			return false, service.ErrNotFound
		}
		delete(users, userID)
		return true, nil
	})
	if err != nil {
		return err
	}

	// 테이블 락을 중첩하지 않도록 사용자 → 팀 → 문서 순서로 하나씩 처리한다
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
	logger.Infof("[Service] user deleted by admin (id: %s, documents: %d)", userID, len(removed))
	return nil
}

// ResetPassword 는 사용자의 비밀번호를 새 값으로 바꾸고 기존 로그인 세션을 모두 끊는다. (관리자 전용)
func (a *APIService) ResetPassword(p service.Principal, userID, newPassword string) error {
	if !p.IsAdmin {
		return service.ErrForbidden
	}
	if !validPassword(newPassword) {
		return service.ErrInvalidInput
	}
	hash, err := password.Hash(newPassword)
	if err != nil {
		return err
	}
	err = a.Dao.WriteUsers(func(users map[string]*entity.User) (bool, error) {
		u, ok := users[userID]
		if !ok {
			return false, service.ErrNotFound
		}
		u.PasswordHash = hash
		u.SessionVersion++
		return true, nil
	})
	if err == nil {
		logger.Infof("[Service] password reset by admin (user id: %s)", userID)
	}
	return err
}
