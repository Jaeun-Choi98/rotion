package service

import (
	"rotion/internal/repository/entity"
	"rotion/internal/service"
	"slices"
	"sort"
	"strings"
)

const (
	personalPrefix = "user:"
	teamPrefix     = "team:"
)

func personalWorkspaceID(userID string) string { return personalPrefix + userID }
func teamWorkspaceID(teamID string) string     { return teamPrefix + teamID }

// ListWorkspaces 는 사용자가 쓸 수 있는 워크스페이스를 돌려준다.
// 일반 사용자: 개인 + 소속 팀. 관리자: 모든 사용자의 개인 워크스페이스 + 모든 팀.
func (a *APIService) ListWorkspaces(p service.Principal) []service.Workspace {
	var personal []service.Workspace
	if p.IsAdmin {
		// 이름은 중복될 수 있으므로 저장소의 순서(이름순, 같으면 생성순)를 그대로 쓴다
		users, _ := a.Users.List()
		for _, u := range users {
			personal = append(personal, service.Workspace{
				ID:   personalWorkspaceID(u.ID),
				Type: service.WorkspacePersonal,
				Name: u.Name,
			})
		}
	} else {
		personal = []service.Workspace{{ID: personalWorkspaceID(p.ID), Type: service.WorkspacePersonal, Name: "개인"}}
	}

	var teams []service.Workspace
	a.Dao.ReadTeams(func(all map[string]*entity.Team) {
		for _, t := range all {
			if p.IsAdmin || slices.Contains(t.MemberIDs, p.ID) {
				teams = append(teams, service.Workspace{ID: teamWorkspaceID(t.ID), Type: service.WorkspaceTeam, Name: t.Name})
			}
		}
	})
	sortWorkspaces(teams)

	return append(personal, teams...)
}

func sortWorkspaces(list []service.Workspace) {
	sort.Slice(list, func(i, j int) bool { return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name) })
}

// canAccess 는 워크스페이스 접근 권한을 확인한다.
// 개인 워크스페이스는 본인만, 팀 워크스페이스는 팀원만, 관리자는 존재하는 모든 워크스페이스.
// 문서 테이블 락 밖에서 호출해야 한다 (사용자/팀 테이블을 읽음).
func (a *APIService) canAccess(p service.Principal, workspaceID string) bool {
	switch {
	case strings.HasPrefix(workspaceID, personalPrefix):
		userID := strings.TrimPrefix(workspaceID, personalPrefix)
		if !p.IsAdmin {
			return userID == p.ID
		}
		_, err := a.Users.FindByID(userID)
		return err == nil
	case strings.HasPrefix(workspaceID, teamPrefix):
		teamID := strings.TrimPrefix(workspaceID, teamPrefix)
		allowed := false
		a.Dao.ReadTeams(func(teams map[string]*entity.Team) {
			if t, ok := teams[teamID]; ok {
				allowed = p.IsAdmin || slices.Contains(t.MemberIDs, p.ID)
			}
		})
		return allowed
	}
	return false
}
