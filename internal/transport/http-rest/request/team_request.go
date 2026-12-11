package request

type CreateTeamRequest struct {
	Name      string   `json:"name" binding:"required"`
	MemberIDs []string `json:"memberIds"`
}

// UpdateTeamRequest 는 PATCH 용. memberIds 를 주면 팀원 목록 전체를 교체한다.
type UpdateTeamRequest struct {
	Name      *string   `json:"name"`
	MemberIDs *[]string `json:"memberIds"`
}
