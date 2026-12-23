package service

import (
	"errors"
	"rotion/internal/config"
	"rotion/internal/repository/entity"
	"rotion/internal/repository/repo"
	"rotion/internal/service"

	"github.com/Jaeun-Choi98/modules/logger"
)

type APIService struct {
	Dao      repo.DBHandlerInterface
	Users    repo.UserStore
	Auth     *config.AuthConfig
	Sessions service.SessionRevoker
	Config   *config.Configuration
}

func NewAPIService(stores *repo.Stores, sessions service.SessionRevoker, cfg *config.Configuration) (service.APIServcieInterface, error) {
	a := &APIService{
		Dao:      stores.Data,
		Users:    stores.Users,
		Auth:     cfg.Auth,
		Sessions: sessions,
		Config:   cfg,
	}
	if err := a.checkAdminConfig(); err != nil {
		return nil, err
	}
	if err := a.migrateLegacyDocuments(); err != nil {
		return nil, err
	}
	return a, nil
}

func (a *APIService) Close() error {
	return a.Dao.Close()
}

// checkAdminConfig 는 관리자와 ID 가 같은 일반 사용자가 있는지 확인한다 (있으면 관리자 로그인이 우선한다).
func (a *APIService) checkAdminConfig() error {
	_, err := a.Users.FindByIDHash(a.Auth.Admin.IDHash)
	switch {
	case err == nil:
		logger.Warnf("[Service] a user has the same id as admin; admin login takes precedence")
	case !errors.Is(err, repo.ErrNotFound):
		return err
	}
	logger.Infof("[Service] admin login enabled (name: %s)", a.Auth.Admin.Name)
	return nil
}

// migrateLegacyDocuments 는 워크스페이스 도입 전 문서(userId 만 있음)를 개인 워크스페이스로 옮긴다.
func (a *APIService) migrateLegacyDocuments() error {
	migrated := 0
	err := a.Dao.WriteDocuments(func(docs map[string]*entity.Document) (bool, error) {
		for _, d := range docs {
			if d.WorkspaceID == "" && d.LegacyUserID != "" {
				d.WorkspaceID = personalWorkspaceID(d.LegacyUserID)
				d.CreatedBy = d.LegacyUserID
				d.LegacyUserID = ""
				migrated++
			}
		}
		return migrated > 0, nil
	})
	if migrated > 0 {
		logger.Infof("[Service] migrated %d legacy documents to personal workspaces", migrated)
	}
	return err
}
