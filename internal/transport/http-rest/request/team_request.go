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

// CleanupUploadsRequest 는 미사용 첨부 파일 정리 요청. 조회한 목록에서 지울 id 를 보낸다.
type CleanupUploadsRequest struct {
	IDs []string `json:"ids" binding:"required"`
}
