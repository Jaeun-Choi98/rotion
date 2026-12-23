// authgen 은 관리자 계정 파일(internal/config/auth.json)을 만든다. 저장소 루트에서 실행한다.
//
//	go run ./cmd/authgen                    # 프롬프트에서 ID, 비밀번호 입력 (입력값이 화면에 보임)
//	printf '%s\n%s\n' 'admin' 'pw' | go run ./cmd/authgen
//
// ID 와 비밀번호는 명령행 인자가 아닌 표준 입력으로 받는다 (셸 기록/프로세스 목록에 남지 않게).
// 파일이 이미 있으면 idHashKey 를 그대로 쓴다. idHashKey 가 바뀌면 기존 user.json 의 ID 를 모두 찾을 수 없다.
package main

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"rotion/internal/infra/password"
)

type authFile struct {
	IDHashKey string `json:"idHashKey"`
	Admin     struct {
		Name    string `json:"name"`
		IDHash  string `json:"idHash"`
		PwdHash string `json:"pwdHash"`
	} `json:"admin"`
}

func main() {
	out := flag.String("o", filepath.Join("internal", "config", "auth.json"), "만들 파일 경로")
	name := flag.String("name", "관리자", "관리자 표시 이름")
	flag.Parse()

	if err := run(*out, strings.TrimSpace(*name)); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(out, name string) error {
	if name == "" {
		return errors.New("표시 이름이 비어 있습니다.")
	}

	key, reused, err := loadOrCreateKey(out)
	if err != nil {
		return err
	}

	stat, _ := os.Stdin.Stat()
	interactive := stat.Mode()&os.ModeCharDevice != 0
	in := bufio.NewReader(os.Stdin)

	id, err := readLine(in, interactive, "관리자 ID: ")
	if err != nil {
		return err
	}
	if password.NormalizeID(id) == "" {
		return errors.New("ID 가 비어 있습니다.")
	}
	pw, err := readLine(in, interactive, "관리자 비밀번호 (8자 이상, 72바이트 이하, 입력값이 화면에 표시됨): ")
	if err != nil {
		return err
	}
	if !password.ValidPassword(pw) {
		return errors.New("비밀번호는 8자 이상, 72바이트 이하여야 합니다.")
	}
	if interactive {
		confirm, err := readLine(in, interactive, "비밀번호 확인: ")
		if err != nil {
			return err
		}
		if confirm != pw {
			return errors.New("비밀번호가 일치하지 않습니다.")
		}
	}

	pwdHash, err := password.Hash(pw)
	if err != nil {
		return fmt.Errorf("비밀번호 해시 생성 실패: %w", err)
	}

	var f authFile
	f.IDHashKey = hex.EncodeToString(key)
	f.Admin.Name = name
	f.Admin.IDHash = password.HashID(key, id)
	f.Admin.PwdHash = pwdHash

	b, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	if err := writeFileAtomic(out, append(b, '\n')); err != nil {
		return fmt.Errorf("파일 저장 실패: %w", err)
	}

	if reused {
		fmt.Fprintf(os.Stderr, "\n기존 %s 의 idHashKey 를 유지했습니다.\n", out)
	}
	fmt.Fprintf(os.Stderr, "%s 를 만들었습니다. 서버를 다시 빌드해야 적용됩니다. 이 파일은 커밋하지 마세요.\n", out)
	return nil
}

// loadOrCreateKey 는 기존 파일의 idHashKey 를 읽고, 없으면 32바이트 랜덤 값을 만든다.
func loadOrCreateKey(path string) ([]byte, bool, error) {
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		key := make([]byte, 32)
		if _, err := rand.Read(key); err != nil {
			return nil, false, err
		}
		return key, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	var f authFile
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, false, fmt.Errorf("기존 %s 를 읽지 못했습니다. 파일을 확인하거나 옮긴 뒤 다시 실행하세요: %w", path, err)
	}
	key, err := hex.DecodeString(f.IDHashKey)
	if err != nil || len(key) < 32 {
		return nil, false, fmt.Errorf("기존 %s 의 idHashKey 가 올바르지 않습니다. 파일을 확인하거나 옮긴 뒤 다시 실행하세요.", path)
	}
	return key, true, nil
}

func readLine(in *bufio.Reader, interactive bool, prompt string) (string, error) {
	if interactive {
		fmt.Fprint(os.Stderr, prompt)
	}
	line, err := in.ReadString('\n')
	if err != nil && line == "" {
		return "", errors.New("표준 입력을 읽지 못했습니다.")
	}
	return strings.TrimRight(line, "\r\n"), nil
}

func writeFileAtomic(path string, data []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Chmod(tmpName, 0o600); err != nil {
		return err
	}
	return os.Rename(tmpName, path)
}
