package rest

import (
	"context"
	"net/http"
	"rotion/internal/config"
	"rotion/internal/transport/http-rest/controller"
	"time"

	"github.com/Jaeun-Choi98/modules/logger"
)

type RESTServer struct {
	server *http.Server
	useTLS int
	cert   string
	key    string
}

func NewRESTServer(controller *controller.Controller, config *config.Configuration) *RESTServer {
	server := &http.Server{
		Addr:              config.RestIp + ":" + config.RestPort,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		Handler:           controller.Router,
	}

	return &RESTServer{
		server: server,
		useTLS: config.TLS,
		cert:   config.SSLCERT,
		key:    config.SSLKEY,
	}
}

func (r *RESTServer) Start() error {
	logger.Infof("[REST] listening on %s (tls: %d)", r.server.Addr, r.useTLS)
	if r.useTLS == 1 {
		return r.server.ListenAndServeTLS(r.cert, r.key)
	}
	return r.server.ListenAndServe()
}

func (r *RESTServer) Shutdown(ctx context.Context) (err error) {
	err = r.server.Shutdown(ctx)
	logger.Infoln("[REST] REST goroutine terminated")
	return err
}
