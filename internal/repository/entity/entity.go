package entity

import "time"

// User 는 일반 사용자 계정 (DATA_DIR/user.json). 필드와 해시 규칙은 AUTH.md 를 따른다.
// 원래 로그인 ID 는 저장하지 않으므로 표시할 수 없다.
type User struct {
	Name    string `json:"name"`   // 표시용, 중복될 수 있음
	IDHash  string `json:"idHash"` // HMAC-SHA256(idHashKey, 정규화한 ID). 사용자 식별 키
	PwdHash string `json:"pwdHash"`
	// ID 는 문서/팀이 참조하는 내부 식별자(uuid). 이전 버전 데이터와 연결하기 위해 유지한다.
	// 없으면 IDHash 를 쓴다.
	ID        string    `json:"id,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
}

// LegacyUser 는 이전 버전의 사용자 파일(DATA_DIR/users.json) 형식. 이전 CLI(cmd/migrate-users)에서만 읽는다.
type LegacyUser struct {
	ID           string    `json:"id"`
	Username     string    `json:"username"`
	Name         string    `json:"name"`
	PasswordHash string    `json:"passwordHash"`
	CreatedAt    time.Time `json:"createdAt"`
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
