package repo

import (
	"fmt"
	"path/filepath"
	"rotion/internal/config"

	"github.com/Jaeun-Choi98/modules/logger"
)

const (
	UserFileName = "user.json"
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
		return &Stores{Users: users, Data: data}, nil
	case config.StorageDB:
		return nil, fmt.Errorf("[STORAGE] MODE=db is not supported yet; use MODE=file")
	default:
		return nil, fmt.Errorf("[STORAGE] unknown MODE: %q", cfg.StorageMode)
	}
}
