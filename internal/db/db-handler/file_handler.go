package dbhandler

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"rotion/internal/db/entity"
	"sync"

	"github.com/Jaeun-Choi98/modules/logger"
)

/**
 * 파일 기반 저장소.
 *
 *  DATA_DIR/users.json            사용자 목록
 *  DATA_DIR/documents.json        문서 메타데이터 목록
 *  DATA_DIR/contents/{id}.json    문서 본문(BlockNote JSON 문자열)
 *
 * 기동 시 메타데이터를 메모리에 올리고, 변경될 때마다 임시 파일에 쓴 뒤 rename 으로 교체한다.
 * 쓰기는 한 프로세스에서만 한다는 전제다 (여러 서버 인스턴스가 같은 DATA_DIR 을 공유하면 안 됨).
 */

var ErrNotFound = errors.New("not found")

var idPattern = regexp.MustCompile(`^[0-9a-fA-F-]{36}$`)

type DBHandlerInterface interface {
	// 사용자. fn 안에서 map 을 변경하고 true 를 반환하면 파일에 저장된다.
	ReadUsers(fn func(users map[string]*entity.User))
	WriteUsers(fn func(users map[string]*entity.User) (bool, error)) error

	// 문서 메타데이터. 규칙은 사용자와 같다.
	ReadDocuments(fn func(docs map[string]*entity.Document))
	WriteDocuments(fn func(docs map[string]*entity.Document) (bool, error)) error

	// 문서 본문
	GetContent(docID string) (string, error)
	SaveContent(docID, content string) error
	DeleteContent(docID string) error

	Close() error
}

type FileHandler struct {
	dir string

	userMu sync.RWMutex
	users  map[string]*entity.User

	docMu sync.RWMutex
	docs  map[string]*entity.Document

	contentMu sync.Mutex
}

func NewDBHandler(dataDir string) (DBHandlerInterface, error) {
	h := &FileHandler{
		dir:   dataDir,
		users: map[string]*entity.User{},
		docs:  map[string]*entity.Document{},
	}
	if err := os.MkdirAll(h.contentDir(), 0o755); err != nil {
		return nil, fmt.Errorf("[DB] failed to create data dir: %w", err)
	}

	var users []*entity.User
	if err := readJSON(h.usersPath(), &users); err != nil {
		return nil, err
	}
	for _, u := range users {
		h.users[u.ID] = u
	}

	var docs []*entity.Document
	if err := readJSON(h.docsPath(), &docs); err != nil {
		return nil, err
	}
	for _, d := range docs {
		h.docs[d.ID] = d
	}

	logger.Infof("[DB] file storage loaded (dir: %s, users: %d, documents: %d)", dataDir, len(h.users), len(h.docs))
	return h, nil
}

func (h *FileHandler) usersPath() string  { return filepath.Join(h.dir, "users.json") }
func (h *FileHandler) docsPath() string   { return filepath.Join(h.dir, "documents.json") }
func (h *FileHandler) contentDir() string { return filepath.Join(h.dir, "contents") }

func (h *FileHandler) contentPath(docID string) (string, error) {
	// id 는 uuid 만 허용해 경로 탐색을 막는다
	if !idPattern.MatchString(docID) {
		return "", ErrNotFound
	}
	return filepath.Join(h.contentDir(), docID+".json"), nil
}

func (h *FileHandler) ReadUsers(fn func(users map[string]*entity.User)) {
	h.userMu.RLock()
	defer h.userMu.RUnlock()
	fn(h.users)
}

func (h *FileHandler) WriteUsers(fn func(users map[string]*entity.User) (bool, error)) error {
	h.userMu.Lock()
	defer h.userMu.Unlock()

	changed, err := fn(h.users)
	if err != nil || !changed {
		return err
	}
	list := make([]*entity.User, 0, len(h.users))
	for _, u := range h.users {
		list = append(list, u)
	}
	return writeJSON(h.usersPath(), list)
}

func (h *FileHandler) ReadDocuments(fn func(docs map[string]*entity.Document)) {
	h.docMu.RLock()
	defer h.docMu.RUnlock()
	fn(h.docs)
}

func (h *FileHandler) WriteDocuments(fn func(docs map[string]*entity.Document) (bool, error)) error {
	h.docMu.Lock()
	defer h.docMu.Unlock()

	changed, err := fn(h.docs)
	if err != nil || !changed {
		return err
	}
	list := make([]*entity.Document, 0, len(h.docs))
	for _, d := range h.docs {
		list = append(list, d)
	}
	return writeJSON(h.docsPath(), list)
}

func (h *FileHandler) GetContent(docID string) (string, error) {
	path, err := h.contentPath(docID)
	if err != nil {
		return "", err
	}
	h.contentMu.Lock()
	defer h.contentMu.Unlock()

	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func (h *FileHandler) SaveContent(docID, content string) error {
	path, err := h.contentPath(docID)
	if err != nil {
		return err
	}
	h.contentMu.Lock()
	defer h.contentMu.Unlock()
	return writeFileAtomic(path, []byte(content))
}

func (h *FileHandler) DeleteContent(docID string) error {
	path, err := h.contentPath(docID)
	if err != nil {
		return err
	}
	h.contentMu.Lock()
	defer h.contentMu.Unlock()
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

func (h *FileHandler) Close() error {
	logger.Infoln("[DB] file storage closed")
	return nil
}

func readJSON(path string, v any) error {
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("[DB] failed to read %s: %w", path, err)
	}
	if err := json.Unmarshal(b, v); err != nil {
		return fmt.Errorf("[DB] failed to parse %s: %w", path, err)
	}
	return nil
}

func writeJSON(path string, v any) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(path, b)
}

// writeFileAtomic 은 같은 디렉터리의 임시 파일에 쓴 뒤 rename 해서, 쓰는 도중 종료되어도 기존 파일이 깨지지 않게 한다.
func writeFileAtomic(path string, data []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)

	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, path)
}
