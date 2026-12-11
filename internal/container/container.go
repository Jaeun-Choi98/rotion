package container

import (
	"rotion/internal/config"
	dbhandler "rotion/internal/db/db-handler"
	"rotion/internal/service"
	apiservice "rotion/internal/service/api-service"
	rest "rotion/internal/transport/http-rest"
	"rotion/internal/transport/http-rest/controller"

	"github.com/gin-gonic/gin"
)

var container *Container

type Container struct {
	Config     *config.Configuration
	Dao        dbhandler.DBHandlerInterface
	ApiService service.APIServcieInterface
	Controller *controller.Controller
	RESTServer *rest.RESTServer
}

func NewContainer(config *config.Configuration) error {

	if container != nil {
		return nil
	}

	dao, err := dbhandler.NewDBHandler(config.DataDir)
	if err != nil {
		return err
	}

	gin.SetMode(gin.ReleaseMode)
	apiService, err := apiservice.NewAPIService(dao, config)
	if err != nil {
		return err
	}
	controller := controller.NewController(gin.New(), apiService, config)
	rest := rest.NewRESTServer(controller, config)

	container = &Container{
		Config:     config,
		Dao:        dao,
		ApiService: apiService,
		Controller: controller,
		RESTServer: rest,
	}

	return nil
}

func GetApiService() service.APIServcieInterface {
	return container.ApiService
}

func GetConfig() *config.Configuration {
	return container.Config
}

func GetDao() dbhandler.DBHandlerInterface {
	return container.Dao
}

func GetRESTServer() *rest.RESTServer {
	return container.RESTServer
}

func DelContainer() {
	container = nil
}
