package container

import (
	"rotion/internal/config"
	"rotion/internal/infra/cache"
	"rotion/internal/repository/repo"
	"rotion/internal/service"
	apiservice "rotion/internal/service/api-service"
	rest "rotion/internal/transport/http-rest"
	"rotion/internal/transport/http-rest/controller"

	"time"

	"github.com/gin-gonic/gin"
)

var container *Container

type Container struct {
	Config     *config.Configuration
	Stores     *repo.Stores
	ApiService service.APIServcieInterface
	Controller *controller.Controller
	RESTServer *rest.RESTServer
}

func NewContainer(config *config.Configuration) error {

	if container != nil {
		return nil
	}

	stores, err := repo.NewStores(config)
	if err != nil {
		return err
	}

	// 로그인 세션은 서버 메모리에만 둔다 (재시작하면 다시 로그인)
	sessions := cache.NewSessionStore(time.Duration(config.SessionHours) * time.Hour)
	limiter := cache.NewLoginLimiter()

	gin.SetMode(gin.ReleaseMode)
	apiService, err := apiservice.NewAPIService(stores, sessions, config)
	if err != nil {
		return err
	}
	controller := controller.NewController(gin.New(), apiService, config, sessions, limiter)
	rest := rest.NewRESTServer(controller, config)

	container = &Container{
		Config:     config,
		Stores:     stores,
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

func GetStores() *repo.Stores {
	return container.Stores
}

func GetRESTServer() *rest.RESTServer {
	return container.RESTServer
}

func DelContainer() {
	container = nil
}
