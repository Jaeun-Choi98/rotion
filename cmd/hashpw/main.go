// hashpw 는 관리자 비밀번호 해시를 만든다.
//
//	go run ./cmd/hashpw            # 프롬프트에서 입력 (입력값이 화면에 보임)
//	printf '%s' 'pw' | go run ./cmd/hashpw
package main

import (
	"bufio"
	"fmt"
	"os"
	"strings"

	"rotion/internal/infra/password"
)

func main() {
	stat, _ := os.Stdin.Stat()
	interactive := stat.Mode()&os.ModeCharDevice != 0
	if interactive {
		fmt.Fprint(os.Stderr, "관리자 비밀번호 (8자 이상, 입력값이 화면에 표시됨): ")
	}

	line, err := bufio.NewReader(os.Stdin).ReadString('\n')
	if err != nil && line == "" {
		fmt.Fprintln(os.Stderr, "비밀번호를 읽지 못했습니다:", err)
		os.Exit(1)
	}
	pw := strings.TrimRight(line, "\r\n")
	if len(pw) < 8 {
		fmt.Fprintln(os.Stderr, "비밀번호는 8자 이상이어야 합니다.")
		os.Exit(1)
	}

	hash, err := password.Hash(pw)
	if err != nil {
		fmt.Fprintln(os.Stderr, "해시 생성 실패:", err)
		os.Exit(1)
	}
	fmt.Println(hash)
	fmt.Fprintf(os.Stderr, "\n빌드 예시:\n  go build -ldflags \"-X 'rotion/internal/config.AdminPasswordHash=%s'\" -o rotion ./cmd/server\n", hash)
}
