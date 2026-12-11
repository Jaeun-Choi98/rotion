package service

import (
	"rotion/internal/config"
	dbhandler "rotion/internal/db/db-handler"
	"rotion/internal/service"
)

type APIService struct {
	Dao    dbhandler.DBHandlerInterface
	Config *config.Configuration
}

func NewAPIService(dao dbhandler.DBHandlerInterface, config *config.Configuration) service.APIServcieInterface {
	return &APIService{
		Dao:    dao,
		Config: config,
	}
}

func (a *APIService) Close() error {
	return a.Dao.Close()
}
