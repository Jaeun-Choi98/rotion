package dbhandler

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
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
 *  DATA_DIR/teams.json            팀 목록
 *  DATA_DIR/documents.json        문서 메타데이터 목록
 *  DATA_DIR/contents/{id}.json    문서 본문(BlockNote JSON 문자열)
 *  DATA_DIR/uploads.json          첨부 파일 메타데이터 목록
 *  DATA_DIR/uploads/{id}          첨부 파일 원본
 *
 * 기동 시 메타데이터를 메모리에 올리고, 변경될 때마다 임시 파일에 쓴 뒤 rename 으로 교체한다.
 * 쓰기는 한 프로세스에서만 한다는 전제다 (여러 서버 인스턴스가 같은 DATA_DIR 을 공유하면 안 됨).
 *
 * 테이블마다 락이 따로 있다. 교착을 막기 위해 Read/Write 콜백 안에서 다른 테이블의 Read/Write 를 호출하지 않는다.
 */

var (
	ErrNotFound = errors.New("not found")
	ErrTooLarge = errors.New("file too large")
)

var idPattern = regexp.MustCompile(`^[0-9a-fA-F-]{36}$`)

type DBHandlerInterface interface {
	// fn 안에서 map 을 변경하고 true 를 반환하면 파일에 저장된다.
	ReadUsers(fn func(users map[string]*entity.User))
	WriteUsers(fn func(users map[string]*entity.User) (bool, error)) error

	ReadTeams(fn func(teams map[string]*entity.Team))
	WriteTeams(fn func(teams map[string]*entity.Team) (bool, error)) error

	ReadDocuments(fn func(docs map[string]*entity.Document))
	WriteDocuments(fn func(docs map[string]*entity.Document) (bool, error)) error

	// 문서 본문
	GetContent(docID string) (string, error)
	SaveContent(docID, content string) error
	DeleteContent(docID string) error

	// 첨부 파일
	ReadUploads(fn func(uploads map[string]*entity.Upload))
	WriteUploads(fn func(uploads map[string]*entity.Upload) (bool, error)) error
	// SaveUploadFile 은 r 을 최대 maxBytes 까지 저장하고 저장한 크기를 돌려준다. 넘으면 ErrTooLarge.
	SaveUploadFile(id string, r io.Reader, maxBytes int64) (int64, error)
	UploadFilePath(id string) (string, error)
	OpenUploadFile(id string) (*os.File, error)
	DeleteUploadFile(id string) error

	Close() error
}

// table 은 id 를 키로 하는 JSON 배열 파일 하나를 메모리에 들고 있는다.
type table[T any] struct {
	path string
	idOf func(*T) string
	mu   sync.RWMutex
	rows map[string]*T
}

func newTable[T any](path string, idOf func(*T) string) (*table[T], error) {
	t := &table[T]{path: path, idOf: idOf, rows: map[string]*T{}}
	var list []*T
	if err := readJSON(path, &list); err != nil {
		return nil, err
	}
	for _, row := range list {
		t.rows[idOf(row)] = row
	}
	return t, nil
}

func (t *table[T]) read(fn func(map[string]*T)) {
	t.mu.RLock()
	defer t.mu.RUnlock()
	fn(t.rows)
}

func (t *table[T]) write(fn func(map[string]*T) (bool, error)) error {
	t.mu.Lock()
	defer t.mu.Unlock()

	changed, err := fn(t.rows)
	if err != nil || !changed {
		return err
	}
	list := make([]*T, 0, len(t.rows))
	for _, row := range t.rows {
		list = append(list, row)
	}
	if err := writeJSON(t.path, list); err != nil {
		logger.Errorf("[DB] failed to write %s: %v", t.path, err)
		return err
	}
	return nil
}

type FileHandler struct {
	dir     string
	users   *table[entity.User]
	teams   *table[entity.Team]
	docs    *table[entity.Document]
	uploads *table[entity.Upload]

	contentMu sync.Mutex
}

func NewDBHandler(dataDir string) (DBHandlerInterface, error) {
	h := &FileHandler{dir: dataDir}
	for _, dir := range []string{h.contentDir(), h.uploadDir()} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, fmt.Errorf("[DB] failed to create data dir: %w", err)
		}
	}

	var err error
	if h.users, err = newTable(filepath.Join(dataDir, "users.json"), func(u *entity.User) string { return u.ID }); err != nil {
		return nil, err
	}
	if h.teams, err = newTable(filepath.Join(dataDir, "teams.json"), func(t *entity.Team) string { return t.ID }); err != nil {
		return nil, err
	}
	if h.docs, err = newTable(filepath.Join(dataDir, "documents.json"), func(d *entity.Document) string { return d.ID }); err != nil {
		return nil, err
	}

	if h.uploads, err = newTable(filepath.Join(dataDir, "uploads.json"), func(u *entity.Upload) string { return u.ID }); err != nil {
		return nil, err
	}

	logger.Infof("[DB] file storage loaded (dir: %s, users: %d, teams: %d, documents: %d, uploads: %d)",
		dataDir, len(h.users.rows), len(h.teams.rows), len(h.docs.rows), len(h.uploads.rows))
	return h, nil
}

func (h *FileHandler) contentDir() string { return filepath.Join(h.dir, "contents") }

func (h *FileHandler) contentPath(docID string) (string, error) {
	// id 는 uuid 만 허용해 경로 탐색을 막는다
	if !idPattern.MatchString(docID) {
		return "", ErrNotFound
	}
	return filepath.Join(h.contentDir(), docID+".json"), nil
}

func (h *FileHandler) ReadUsers(fn func(map[string]*entity.User)) { h.users.read(fn) }
func (h *FileHandler) WriteUsers(fn func(map[string]*entity.User) (bool, error)) error {
	return h.users.write(fn)
}

func (h *FileHandler) ReadTeams(fn func(map[string]*entity.Team)) { h.teams.read(fn) }
func (h *FileHandler) WriteTeams(fn func(map[string]*entity.Team) (bool, error)) error {
	return h.teams.write(fn)
}

func (h *FileHandler) ReadDocuments(fn func(map[string]*entity.Document)) { h.docs.read(fn) }
func (h *FileHandler) WriteDocuments(fn func(map[string]*entity.Document) (bool, error)) error {
	return h.docs.write(fn)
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

func (h *FileHandler) uploadDir() string { return filepath.Join(h.dir, "uploads") }

func (h *FileHandler) ReadUploads(fn func(map[string]*entity.Upload)) { h.uploads.read(fn) }
func (h *FileHandler) WriteUploads(fn func(map[string]*entity.Upload) (bool, error)) error {
	return h.uploads.write(fn)
}

func (h *FileHandler) UploadFilePath(id string) (string, error) {
	// id 는 uuid 만 허용해 경로 탐색을 막는다
	if !idPattern.MatchString(id) {
		return "", ErrNotFound
	}
	return filepath.Join(h.uploadDir(), id), nil
}

func (h *FileHandler) SaveUploadFile(id string, r io.Reader, maxBytes int64) (int64, error) {
	path, err := h.UploadFilePath(id)
	if err != nil {
		return 0, err
	}
	tmp, err := os.CreateTemp(h.uploadDir(), ".tmp-*")
	if err != nil {
		return 0, err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)

	// 제한보다 1바이트 더 읽어서 초과 여부를 판단한다
	n, err := io.Copy(tmp, io.LimitReader(r, maxBytes+1))
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return 0, err
	}
	if n > maxBytes {
		return 0, ErrTooLarge
	}
	if err := os.Rename(tmpName, path); err != nil {
		return 0, err
	}
	return n, nil
}

// OpenUploadFile 은 저장된 첨부 파일을 읽기용으로 연다. 호출한 쪽에서 닫아야 한다.
func (h *FileHandler) OpenUploadFile(id string) (*os.File, error) {
	path, err := h.UploadFilePath(id)
	if err != nil {
		return nil, err
	}
	return os.Open(path)
}

func (h *FileHandler) DeleteUploadFile(id string) error {
	path, err := h.UploadFilePath(id)
	if err != nil {
		return err
	}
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
