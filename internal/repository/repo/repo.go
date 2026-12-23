package repo

import (
	"fmt"
	"path/filepath"
	"rotion/internal/config"

	"github.com/Jaeun-Choi98/modules/logger"
)

const (
	UserFileName       = "user.json"
	LegacyUserFileName = "users.json"
)

// Stores 는 서비스가 쓰는 저장소 묶음.
type Stores struct {
	Users UserStore
	Data  DBHandlerInterface // 팀, 문서, 본문, 첨부 파일
}

// NewStores 는 STORAGE.MODE 에 맞는 저장소를 만든다. 저장 방식 분기는 이곳에만 둔다.
func NewStores(cfg *config.Configuration) (*Stores, error) {
	switch cfg.StorageMode {
	case config.StorageFile:
		logger.Infof("[DB] storage mode: file (dir: %s)", cfg.DataDir)
		data, err := NewDBHandler(cfg.DataDir)
		if err != nil {
			return nil, err
		}
		userPath := filepath.Join(cfg.DataDir, UserFileName)
		users, err := newUserFileStore(userPath)
		if err != nil {
			return nil, err
		}
		warnLegacyUsers(cfg.DataDir, userPath)
		return &Stores{Users: users, Data: data}, nil
	case config.StorageDB:
		return nil, fmt.Errorf("[STORAGE] MODE=db is not supported yet; use MODE=file")
	default:
		return nil, fmt.Errorf("[STORAGE] unknown MODE: %q", cfg.StorageMode)
	}
}

// warnLegacyUsers 는 이전 버전 사용자 파일만 있고 새 파일이 없으면 이전 CLI 실행을 안내한다. 자동으로 옮기지 않는다.
func warnLegacyUsers(dataDir, userPath string) {
	if fileExists(userPath) {
		return
	}
	legacy, err := ReadLegacyUsers(filepath.Join(dataDir, LegacyUserFileName))
	if err != nil || len(legacy) == 0 {
		return
	}
	logger.Warnf("[DB] %s has %d users from the previous version but %s does not exist. "+
		"Those users cannot log in until you run 'migrate-users'.", LegacyUserFileName, len(legacy), UserFileName)
}
