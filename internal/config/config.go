package config

import (
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/go-ini/ini"
)

const (
	TEST    = 0
	PRODUCT = 1
)

const (
	StorageFile = "file"
	StorageDB   = "db"
)

// DefaultCookieName 은 [AUTH] COOKIE_NAME 이 없을 때 쓰는 세션 쿠키 이름.
// 쿠키는 포트를 구분하지 않으므로 같은 호스트의 다른 프로젝트와 겹치지 않게 프로젝트 이름을 붙인다.
const DefaultCookieName = "rotion-session"

// cookieNamePattern 은 "<프로젝트명>-session" 형식(영문 소문자, 숫자, 하이픈)만 허용한다.
var cookieNamePattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*-session$`)

type Configuration struct {
	// 기준 폴더: env.ini, data/, build/, log/ 의 상대 경로 기준 (기본값: 실행 파일이 있는 폴더)
	BaseDir string

	// http-rest
	RestIp   string
	RestPort string
	Cors     []string
	TLS      int
	SSLCERT  string
	SSLKEY   string
	// SPA 빌드 결과물 폴더
	BuildDir string

	// log - 기동 시 초기값
	LogDir   string
	LogLevel string
	LogDump  bool

	// deploy env
	DeployMode int

	// 저장 방식: file | db
	StorageMode string
	// 파일 저장소 루트 경로 (절대 경로)
	DataDir string
	// 첨부 파일 1개 최대 크기(MB)
	MaxUploadMB int
	// 미사용 첨부 파일 정리 유예 시간. 업로드/문서 수정 후 이 시간이 지나야 정리 대상이 된다.
	OrphanGraceHours int

	// 인증
	SessionHours int
	CookieSecure bool
	CookieName   string // 세션 쿠키 이름. 발급·조회·삭제 모두 이 값을 쓴다
	Auth         *AuthConfig
}

// ParseBaseDir 는 -base-dir 플래그를 읽어 기준 폴더를 돌려준다.
// 플래그가 없으면 실행 파일이 있는 폴더를 쓴다 (서비스/작업 스케줄러로 실행하면 작업 디렉터리가 달라지므로).
// go run 은 실행 파일을 임시 폴더에 만들기 때문에 개발 중에는 -base-dir . 을 지정한다.
func ParseBaseDir() (string, error) {
	baseDir := flag.String("base-dir", "", "env.ini 와 data/ 가 있는 기준 폴더 (기본값: 실행 파일이 있는 폴더)")
	flag.Parse()
	return ResolveBaseDir(*baseDir)
}

func ResolveBaseDir(dir string) (string, error) {
	if dir != "" {
		return filepath.Abs(dir)
	}
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}
	return filepath.Dir(exe), nil
}

func NewConfiguration(baseDir string) (*Configuration, error) {
	cfgFile, err := ini.Load(filepath.Join(baseDir, "env.ini"))
	if err != nil {
		return nil, err
	}
	cfg, err := initConfig(cfgFile, baseDir)
	if err != nil {
		return nil, err
	}
	if cfg.Auth, err = LoadAuth(); err != nil {
		return nil, err
	}
	return cfg, nil
}

// resolvePath 는 상대 경로를 기준 폴더 기준의 절대 경로로 바꾼다.
func resolvePath(baseDir, p string) string {
	if p == "" || filepath.IsAbs(p) {
		return p
	}
	return filepath.Join(baseDir, p)
}

func initConfig(cfgFile *ini.File, baseDir string) (*Configuration, error) {
	config := &Configuration{BaseDir: baseDir}

	config.RestIp = cfgFile.Section("REST").Key("IP").MustString("")
	config.RestPort = cfgFile.Section("REST").Key("PORT").MustString("8080")
	config.TLS = cfgFile.Section("REST").Key("TLS").MustInt(0)
	config.SSLCERT = resolvePath(baseDir, cfgFile.Section("REST").Key("SSLCERT").MustString(""))
	config.SSLKEY = resolvePath(baseDir, cfgFile.Section("REST").Key("SSLKEY").MustString(""))
	config.BuildDir = filepath.Join(baseDir, "build")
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

	storage := cfgFile.Section("STORAGE")
	config.StorageMode = strings.ToLower(strings.TrimSpace(storage.Key("MODE").MustString(StorageFile)))
	if config.StorageMode != StorageFile && config.StorageMode != StorageDB {
		return nil, fmt.Errorf("[STORAGE] MODE must be file or db, got %q", config.StorageMode)
	}
	// DATADIR 이 없으면 이전 키 DATA_DIR 을 읽는다 (기존 env.ini 호환)
	dataDir := storage.Key("DATADIR").String()
	if dataDir == "" {
		dataDir = storage.Key("DATA_DIR").MustString("./data")
	}
	config.DataDir = resolvePath(baseDir, dataDir)
	config.MaxUploadMB = storage.Key("MAX_UPLOAD_MB").MustInt(20)
	if config.MaxUploadMB <= 0 {
		config.MaxUploadMB = 20
	}
	config.OrphanGraceHours = storage.Key("ORPHAN_GRACE_HOURS").MustInt(24)
	if config.OrphanGraceHours < 1 {
		config.OrphanGraceHours = 1
	}

	config.SessionHours = cfgFile.Section("AUTH").Key("SESSION_HOURS").MustInt(8)
	if config.SessionHours < 1 {
		return nil, errors.New("[AUTH] SESSION_HOURS must be 1 or more")
	}
	config.CookieSecure = cfgFile.Section("AUTH").Key("COOKIE_SECURE").MustBool(config.TLS > 0)
	config.CookieName = cfgFile.Section("AUTH").Key("COOKIE_NAME").MustString(DefaultCookieName)
	if !cookieNamePattern.MatchString(config.CookieName) {
		return nil, fmt.Errorf("[AUTH] COOKIE_NAME %q must be '<project>-session' (lowercase letters, digits, hyphens), e.g. %s",
			config.CookieName, DefaultCookieName)
	}

	config.LogDir = filepath.Join(baseDir, "log")
	config.LogLevel = cfgFile.Section("LOG").Key("LEVEL").MustString("INFO")
	config.LogDump = cfgFile.Section("LOG").Key("DUMP").MustBool(true)

	return config, nil
}
