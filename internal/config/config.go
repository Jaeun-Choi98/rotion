package config

import (
	"fmt"
	"strings"

	"github.com/Jaeun-Choi98/modules/logger"
	"github.com/go-ini/ini"
)

const (
	TEST    = 0
	PRODUCT = 1
)

type Configuration struct {
	// http-rest
	RestIp   string
	RestPort string
	Cors     []string
	TLS      int
	SSLCERT  string
	SSLKEY   string

	// log - 기동 시 초기값
	LogLevel string
	LogDump  bool

	// deploy env
	DeployMode int

	// 파일 저장소 루트 경로
	DataDir string

	// 인증
	JwtSecret        string
	JwtExpireMinutes int
	CookieSecure     bool
}

func NewConfiguration() (*Configuration, error) {
	cfgFile, err := ini.Load("env.ini")
	if err != nil {
		logger.Infoln(err)
		return nil, err
	}
	cfg := initConfig(cfgFile)
	if cfg.JwtSecret == "" {
		return nil, fmt.Errorf("[AUTH] JWT_SECRET is empty")
	}
	return cfg, nil
}

func initConfig(cfgFile *ini.File) *Configuration {
	config := &Configuration{}

	config.RestIp = cfgFile.Section("REST").Key("IP").MustString("")
	config.RestPort = cfgFile.Section("REST").Key("PORT").MustString("8080")
	config.TLS = cfgFile.Section("REST").Key("TLS").MustInt(0)
	config.SSLCERT = cfgFile.Section("REST").Key("SSLCERT").MustString("")
	config.SSLKEY = cfgFile.Section("REST").Key("SSLKEY").MustString("")
	corsStr := cfgFile.Section("REST").Key("CORS").MustString("")
	var cors []string
	for _, origin := range strings.Split(corsStr, ",") {
		origin = strings.TrimSpace(origin)
		if origin == "" {
			continue
		}
		cors = append(cors, fmt.Sprintf("http://%s", origin))
		if config.TLS > 0 {
			cors = append(cors, fmt.Sprintf("https://%s", origin))
		}
	}
	config.Cors = cors

	config.DeployMode = cfgFile.Section("DEPLOY_STAGE").Key("MODE").MustInt(TEST)

	config.DataDir = cfgFile.Section("STORAGE").Key("DATA_DIR").MustString("./data")

	config.JwtSecret = cfgFile.Section("AUTH").Key("JWT_SECRET").MustString("")
	config.JwtExpireMinutes = cfgFile.Section("AUTH").Key("JWT_EXPIRE_MINUTES").MustInt(720)
	config.CookieSecure = cfgFile.Section("AUTH").Key("COOKIE_SECURE").MustBool(config.TLS > 0)

	config.LogLevel = cfgFile.Section("LOG").Key("LEVEL").MustString("INFO")
	config.LogDump = cfgFile.Section("LOG").Key("DUMP").MustBool(true)

	return config
}
