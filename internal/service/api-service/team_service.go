package service

import (
	"rotion/internal/db/entity"
	"rotion/internal/service"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

const maxTeamNameLength = 50

// 관리자 전용 기능. 컨트롤러의 AdminOnly 미들웨어와 별개로 서비스에서도 권한을 확인한다.

func (a *APIService) ListUsers(p service.Principal) ([]entity.User, error) {
	if !p.IsAdmin {
		return nil, service.ErrForbidden
	}
	result := []entity.User{}
	a.Dao.ReadUsers(func(users map[string]*entity.User) {
		for _, u := range users {
			result = append(result, *u)
		}
	})
	sort.Slice(result, func(i, j int) bool { return strings.ToLower(result[i].Name) < strings.ToLower(result[j].Name) })
	return result, nil
}

func (a *APIService) ListTeams(p service.Principal) ([]entity.Team, error) {
	if !p.IsAdmin {
		return nil, service.ErrForbidden
	}
	result := []entity.Team{}
	a.Dao.ReadTeams(func(teams map[string]*entity.Team) {
		for _, t := range teams {
			copied := *t
			copied.MemberIDs = slices.Clone(t.MemberIDs)
			result = append(result, copied)
		}
	})
	sort.Slice(result, func(i, j int) bool { return strings.ToLower(result[i].Name) < strings.ToLower(result[j].Name) })
	return result, nil
}

func (a *APIService) CreateTeam(p service.Principal, name string, memberIDs []string) (entity.Team, error) {
	if !p.IsAdmin {
		return entity.Team{}, service.ErrForbidden
	}
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > maxTeamNameLength {
		return entity.Team{}, service.ErrInvalidInput
	}
	members, err := a.validMembers(memberIDs)
	if err != nil {
		return entity.Team{}, err
	}

	team := &entity.Team{ID: uuid.NewString(), Name: name, MemberIDs: members, CreatedAt: time.Now()}
	err = a.Dao.WriteTeams(func(teams map[string]*entity.Team) (bool, error) {
		if teamNameTaken(teams, name, "") {
			return false, service.ErrDuplicateTeam
		}
		teams[team.ID] = team
		return true, nil
	})
	if err != nil {
		return entity.Team{}, err
	}
	return *team, nil
}

// UpdateTeam 은 팀 이름 또는 팀원 목록(전체 교체)을 바꾼다. nil 인 항목은 변경하지 않는다.
func (a *APIService) UpdateTeam(p service.Principal, teamID string, name *string, memberIDs *[]string) (entity.Team, error) {
	if !p.IsAdmin {
		return entity.Team{}, service.ErrForbidden
	}
	if name != nil {
		n := strings.TrimSpace(*name)
		if n == "" || utf8.RuneCountInString(n) > maxTeamNameLength {
			return entity.Team{}, service.ErrInvalidInput
		}
		name = &n
	}
	var members []string
	if memberIDs != nil {
		var err error
		if members, err = a.validMembers(*memberIDs); err != nil {
			return entity.Team{}, err
		}
	}

	var updated entity.Team
	err := a.Dao.WriteTeams(func(teams map[string]*entity.Team) (bool, error) {
		t, ok := teams[teamID]
		if !ok {
			return false, service.ErrNotFound
		}
		if name != nil {
			if teamNameTaken(teams, *name, teamID) {
				return false, service.ErrDuplicateTeam
			}
			t.Name = *name
		}
		if memberIDs != nil {
			t.MemberIDs = members
		}
		updated = *t
		updated.MemberIDs = slices.Clone(t.MemberIDs)
		return true, nil
	})
	return updated, err
}

// DeleteTeam 은 팀과 팀 워크스페이스의 모든 문서를 영구 삭제한다.
func (a *APIService) DeleteTeam(p service.Principal, teamID string) error {
	if !p.IsAdmin {
		return service.ErrForbidden
	}
	err := a.Dao.WriteTeams(func(teams map[string]*entity.Team) (bool, error) {
		if _, ok := teams[teamID]; !ok {
			return false, service.ErrNotFound
		}
		delete(teams, teamID)
		return true, nil
	})
	if err != nil {
		return err
	}

	workspaceID := teamWorkspaceID(teamID)
	var removed []string
	err = a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		for id, d := range docs {
			if d.WorkspaceID == workspaceID {
				removed = append(removed, id)
				delete(docs, id)
			}
		}
		return len(removed) > 0, nil
	})
	if err != nil {
		return err
	}
	a.deleteContents(removed)
	return nil
}

// validMembers 는 중복을 제거하고, 존재하지 않는 사용자 id 가 있으면 ErrInvalidInput 을 돌려준다.
func (a *APIService) validMembers(ids []string) ([]string, error) {
	result := []string{}
	var invalid bool
	a.Dao.ReadUsers(func(users map[string]*entity.User) {
		for _, id := range ids {
			if _, ok := users[id]; !ok {
				invalid = true
				return
			}
			if !slices.Contains(result, id) {
				result = append(result, id)
			}
		}
	})
	if invalid {
		return nil, service.ErrInvalidInput
	}
	return result, nil
}

func teamNameTaken(teams map[string]*entity.Team, name, exceptID string) bool {
	for id, t := range teams {
		if id != exceptID && strings.EqualFold(t.Name, name) {
			return true
		}
	}
	return false
}
