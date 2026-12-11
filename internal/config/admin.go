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
 */
var (
	AdminUsername     = "admin"
	AdminPasswordHash = ""
)

// AdminID 는 관리자 토큰/작성자 표시에 쓰는 고정 식별자 (일반 사용자 id 는 uuid 라 겹치지 않음)
const AdminID = "admin"
