// migrate-users 는 이전 버전 사용자 파일(DATA_DIR/users.json)을 새 형식(DATA_DIR/user.json)으로 옮긴다.
// 서버와 같은 auth.json(idHashKey)으로 빌드해야 한다. 서버를 멈춘 상태에서 한 번만 실행한다.
//
//	go build -o migrate-users ./cmd/migrate-users
//	./migrate-users                  # 실행 파일이 있는 폴더의 env.ini 와 data/ 를 쓴다
//	./migrate-users -base-dir /opt/rotion
//
// 원본 users.json 은 바꾸거나 지우지 않는다. 대상 user.json 이 비어 있을 때만 실행한다.
package main

import (
	"fmt"
	"os"

	"rotion/internal/config"
	"rotion/internal/repository/repo"
)

func main() {
	baseDir, err := config.ParseBaseDir()
	if err != nil {
		fail(err)
	}
	cfg, err := config.NewConfiguration(baseDir)
	if err != nil {
		fail(err)
	}
	if cfg.StorageMode != config.StorageFile {
		fail(fmt.Errorf("STORAGE.MODE is %q; this command migrates file storage only", cfg.StorageMode))
	}

	res, err := repo.MigrateLegacyUsers(cfg.DataDir, cfg.Auth.IDHashKey, cfg.Auth.Admin.IDHash)
	fmt.Fprintf(os.Stderr, "원본: %s\n대상: %s\n", res.LegacyPath, res.TargetPath)
	if err != nil {
		fail(err)
	}
	fmt.Fprintf(os.Stderr, "원본 사용자: %d명, 옮긴 사용자: %d명 (다시 읽은 건수: %d명, 원본과 일치)\n", res.Source, res.Written, res.Reloaded)
	fmt.Fprintln(os.Stderr, "원본 users.json 은 그대로 두었습니다. 사용자가 로그인하면 비밀번호가 bcrypt 로 다시 저장됩니다.")
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "이전 실패:", err)
	os.Exit(1)
}
