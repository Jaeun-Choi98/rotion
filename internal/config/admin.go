package config

/**
 * 관리자 계정. 파일에 저장하지 않고 바이너리에 포함한다.
 *
 * 값은 소스에 직접 하드코딩하거나, 빌드 시 -ldflags 로 주입한다 (-X 는 string 변수에만 동작하므로 const 가 아닌 var).
 *
 *   # 해시 생성 (cmd/hashpw)
 *   go run ./cmd/hashpw
 *
 *   # 빌드 시 주입 ($ 가 있으므로 작은따옴표 필수)
 *   go build -ldflags "-X 'rotion/internal/config.AdminUsername=admin' \
 *     -X 'rotion/internal/config.AdminPasswordHash=pbkdf2-sha256\$210000\$...\$...'" ./cmd/server
 *
 * AdminPasswordHash 가 비어 있으면 관리자 로그인은 비활성화된다.
 *
 * 기본 비밀번호는 admin1234 이다. 운영 배포 시에는 반드시 위 방법으로 다른 해시를 주입한다
 * (기본 비밀번호로 실행되면 서버 시작 시 경고 로그를 남긴다).
 */
var (
	AdminUsername     = "admin"
	AdminPasswordHash = "pbkdf2-sha256$210000$IlEHovvNRyha0wM1TTEe6w$KnaYfWf2VNRFpe5CKCK5ADf4IHXu/E7EBxCME0e6ZEc"
)

// DefaultAdminPassword 는 기본 해시의 원래 비밀번호. 기본값으로 실행 중인지 경고하는 데만 쓴다.
const DefaultAdminPassword = "admin1234"

// AdminID 는 관리자 토큰/작성자 표시에 쓰는 고정 식별자 (일반 사용자 id 는 uuid 라 겹치지 않음)
const AdminID = "admin"
