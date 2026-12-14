package entity

import "time"

type User struct {
	ID           string `json:"id"`
	Username     string `json:"username"`
	Name         string `json:"name"`
	PasswordHash string `json:"passwordHash"`
	// 비밀번호 초기화 시 증가. 토큰의 값과 다르면 기존 로그인 세션을 무효로 본다.
	SessionVersion int       `json:"sessionVersion"`
	CreatedAt      time.Time `json:"createdAt"`
}

// Team 은 여러 사용자가 하나의 워크스페이스를 공유하는 그룹. 관리자만 생성/수정한다.
type Team struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	MemberIDs []string  `json:"memberIds"`
	CreatedAt time.Time `json:"createdAt"`
}

// Document 는 문서 메타데이터. 본문(content)은 크기가 커서 별도 파일에 저장한다.
type Document struct {
	ID          string `json:"id"`
	WorkspaceID string `json:"workspaceId"` // "user:{userId}" 또는 "team:{teamId}"
	CreatedBy   string `json:"createdBy"`
	Title       string `json:"title"`
	ParentID    string `json:"parentId"` // 빈 문자열이면 최상위
	IsArchived  bool   `json:"isArchived"`
	IsPublished bool   `json:"isPublished"`
	// 본문 폭: "narrow" | "wide" | "full". 빈 문자열이면 기본 폭.
	Width string `json:"width,omitempty"`
	// Order 는 같은 부모 안에서의 순서(작을수록 위). 같으면 생성순. 기존 문서는 0.
	Order     int       `json:"order,omitempty"`
	Version   int64     `json:"version"` // 제목/본문이 바뀔 때마다 증가 (동시 편집 충돌 감지용)
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`

	// 워크스페이스 도입 전 데이터의 소유자. 기동 시 WorkspaceID 로 옮긴 뒤 비운다.
	LegacyUserID string `json:"userId,omitempty"`
}

// Upload 는 문서에 첨부된 파일(이미지/영상/파일 블록). 실제 파일은 DATA_DIR/uploads/{id} 에 저장한다.
// 접근 권한은 소속 문서를 따른다.
type Upload struct {
	ID         string    `json:"id"`
	DocumentID string    `json:"documentId"`
	Name       string    `json:"name"`
	MimeType   string    `json:"mimeType"`
	Size       int64     `json:"size"`
	CreatedBy  string    `json:"createdBy"`
	CreatedAt  time.Time `json:"createdAt"`
}
