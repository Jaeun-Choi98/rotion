package repo

import (
	"errors"
	"fmt"
	"path/filepath"
	"rotion/internal/infra/password"
	"rotion/internal/repository/entity"
)

// MigrateResult 는 사용자 이전 결과. 원본과 대상 건수를 비교할 수 있게 돌려준다.
type MigrateResult struct {
	LegacyPath string
	TargetPath string
	Source     int
	Written    int
	Reloaded   int
}

// MigrateLegacyUsers 는 이전 버전 사용자 파일(users.json)을 읽어 새 형식(user.json)으로 쓴다.
//   - 원본은 읽기만 하고 바꾸거나 지우지 않는다
//   - 대상 파일이 이미 있고 비어 있지 않으면 실행하지 않는다
//   - ID 는 해시로 바꾸고, 기존 비밀번호 해시(PBKDF2)는 그대로 옮긴다. 사용자가 로그인하면 bcrypt 로 다시 저장된다
//   - 내부 식별자(id)를 유지해 문서/팀과의 연결이 그대로 남는다
//   - 문제가 있는 사용자가 하나라도 있으면 아무것도 쓰지 않는다
func MigrateLegacyUsers(dataDir string, idHashKey []byte, adminIDHash string) (MigrateResult, error) {
	res := MigrateResult{
		LegacyPath: filepath.Join(dataDir, LegacyUserFileName),
		TargetPath: filepath.Join(dataDir, UserFileName),
	}

	var existing []entity.User
	if err := readJSON(res.TargetPath, &existing); err != nil {
		return res, err
	}
	if len(existing) > 0 {
		return res, fmt.Errorf("%s already has %d users; migration runs only when the target is empty", res.TargetPath, len(existing))
	}

	legacy, err := ReadLegacyUsers(res.LegacyPath)
	if err != nil {
		return res, err
	}
	res.Source = len(legacy)
	if len(legacy) == 0 {
		return res, fmt.Errorf("%s has no users to migrate", res.LegacyPath)
	}

	users := make([]entity.User, 0, len(legacy))
	seenHash := map[string]string{}
	seenID := map[string]bool{}
	var problems []error
	for i, l := range legacy {
		label := fmt.Sprintf("#%d (name: %s)", i+1, l.Name)
		switch {
		case l.ID == "":
			problems = append(problems, fmt.Errorf("%s: empty id", label))
			continue
		case password.NormalizeID(l.Username) == "":
			problems = append(problems, fmt.Errorf("%s: empty username", label))
			continue
		case !password.IsValidHash(l.PasswordHash):
			problems = append(problems, fmt.Errorf("%s: unknown password hash format", label))
			continue
		}
		idHash := password.HashID(idHashKey, l.Username)
		if password.EqualIDHash(idHash, adminIDHash) {
			problems = append(problems, fmt.Errorf("%s: same id as admin", label))
			continue
		}
		if prev, ok := seenHash[idHash]; ok {
			problems = append(problems, fmt.Errorf("%s: same id as %s (ids are compared case-insensitively)", label, prev))
			continue
		}
		if seenID[l.ID] {
			problems = append(problems, fmt.Errorf("%s: duplicate internal id", label))
			continue
		}
		seenHash[idHash] = label
		seenID[l.ID] = true
		users = append(users, entity.User{
			Name:      l.Name,
			IDHash:    idHash,
			PwdHash:   l.PasswordHash,
			ID:        l.ID,
			CreatedAt: l.CreatedAt,
		})
	}
	if len(problems) > 0 {
		return res, errors.Join(append([]error{errors.New("nothing was written")}, problems...)...)
	}

	if err := writeJSON(res.TargetPath, users); err != nil {
		return res, err
	}
	res.Written = len(users)

	// 저장한 파일을 다시 읽어 건수를 비교한다
	reloaded, err := newUserFileStore(res.TargetPath)
	if err != nil {
		return res, err
	}
	res.Reloaded = len(reloaded.users)
	if res.Reloaded != res.Source {
		return res, fmt.Errorf("count mismatch: source %d, written %d", res.Source, res.Reloaded)
	}
	return res, nil
}
