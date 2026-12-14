package service

import (
	"rotion/internal/config"
	dbhandler "rotion/internal/db/db-handler"
	"rotion/internal/db/entity"
	"rotion/internal/infra/password"
	"rotion/internal/service"
	"strings"

	"github.com/Jaeun-Choi98/modules/logger"
)

type APIService struct {
	Dao    dbhandler.DBHandlerInterface
	Config *config.Configuration
}

func NewAPIService(dao dbhandler.DBHandlerInterface, cfg *config.Configuration) (service.APIServcieInterface, error) {
	a := &APIService{
		Dao:    dao,
		Config: cfg,
	}
	a.checkAdminConfig()
	if err := a.migrateLegacyDocuments(); err != nil {
		return nil, err
	}
	return a, nil
}

func (a *APIService) Close() error {
	return a.Dao.Close()
}

func (a *APIService) checkAdminConfig() {
	if config.AdminPasswordHash == "" {
		logger.Infoln("[Service] admin password hash is not set, admin login disabled")
		return
	}
	if !password.IsValidHash(config.AdminPasswordHash) {
		logger.Errorf("[Service] admin password hash is malformed, admin login disabled")
		return
	}
	if password.Verify(config.AdminPasswordHash, config.DefaultAdminPassword) {
		logger.Warnf("[Service] admin is using the default password; inject a new hash at build time before production use")
	}
	a.Dao.ReadUsers(func(users map[string]*entity.User) {
		for _, u := range users {
			if strings.EqualFold(u.Username, config.AdminUsername) {
				logger.Warnf("[Service] user '%s' has the same username as admin; admin login takes precedence", u.Username)
			}
		}
	})
	logger.Infof("[Service] admin login enabled (username: %s)", config.AdminUsername)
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
