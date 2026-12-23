package repo

import (
	"errors"
	"fmt"
	"os"
	"rotion/internal/repository/entity"
	"sort"
	"strings"
	"sync"

	"github.com/Jaeun-Choi98/modules/logger"
)

var ErrDuplicate = errors.New("duplicate")

// UserStore 는 일반 사용자 계정 저장소. 핸들러/서비스는 파일인지 DB 인지 모른다.
type UserStore interface {
	// List 는 이름순(같으면 생성순)으로 돌려준다.
	List() ([]entity.User, error)
	FindByIDHash(idHash string) (entity.User, error)
	// FindByID 는 문서/팀이 참조하는 내부 식별자로 찾는다.
	FindByID(id string) (entity.User, error)
	// Add 는 idHash 가 이미 있으면 ErrDuplicate.
	Add(user entity.User) error
	Delete(idHash string) error
	UpdatePassword(idHash, pwdHash string) error
}

// userFileStore 는 user.json 하나를 메모리에 들고 있는 UserStore.
// 중복 확인부터 저장까지 하나의 쓰기 잠금 안에서 처리하고, 저장에 실패하면 메모리 상태도 바꾸지 않는다.
type userFileStore struct {
	path  string
	mu    sync.RWMutex
	users []entity.User
}

func newUserFileStore(path string) (*userFileStore, error) {
	s := &userFileStore{path: path}
	var list []entity.User
	// 파일이 없으면 빈 목록, 파싱할 수 없으면 오류 (빈 목록으로 덮어쓰지 않는다)
	if err := readJSON(path, &list); err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	for i := range list {
		u := &list[i]
		if u.IDHash == "" || u.PwdHash == "" {
			return nil, fmt.Errorf("[DB] %s: user #%d has empty idHash or pwdHash", path, i+1)
		}
		if seen[u.IDHash] {
			return nil, fmt.Errorf("[DB] %s: duplicate idHash (user #%d)", path, i+1)
		}
		seen[u.IDHash] = true
		if u.ID == "" {
			u.ID = u.IDHash
		}
	}
	s.users = list
	return s, nil
}

func (s *userFileStore) List() ([]entity.User, error) {
	s.mu.RLock()
	list := append([]entity.User(nil), s.users...)
	s.mu.RUnlock()
	sort.SliceStable(list, func(i, j int) bool {
		a, b := strings.ToLower(list[i].Name), strings.ToLower(list[j].Name)
		if a != b {
			return a < b
		}
		return list[i].CreatedAt.Before(list[j].CreatedAt)
	})
	return list, nil
}

func (s *userFileStore) find(match func(*entity.User) bool) (entity.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.users {
		if match(&s.users[i]) {
			return s.users[i], nil
		}
	}
	return entity.User{}, ErrNotFound
}

func (s *userFileStore) FindByIDHash(idHash string) (entity.User, error) {
	return s.find(func(u *entity.User) bool { return u.IDHash == idHash })
}

func (s *userFileStore) FindByID(id string) (entity.User, error) {
	return s.find(func(u *entity.User) bool { return u.ID == id })
}

// update 는 복사본을 바꿔 저장하고, 저장에 성공했을 때만 메모리에 반영한다.
func (s *userFileStore) update(fn func(list []entity.User) ([]entity.User, error)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next, err := fn(append([]entity.User(nil), s.users...))
	if err != nil {
		return err
	}
	if err := writeJSON(s.path, next); err != nil {
		logger.Errorf("[DB] failed to write %s: %v", s.path, err)
		return err
	}
	s.users = next
	return nil
}

func (s *userFileStore) Add(user entity.User) error {
	return s.update(func(list []entity.User) ([]entity.User, error) {
		for _, u := range list {
			if u.IDHash == user.IDHash || u.ID == user.ID {
				return nil, ErrDuplicate
			}
		}
		return append(list, user), nil
	})
}

func (s *userFileStore) Delete(idHash string) error {
	return s.update(func(list []entity.User) ([]entity.User, error) {
		for i, u := range list {
			if u.IDHash == idHash {
				return append(list[:i], list[i+1:]...), nil
			}
		}
		return nil, ErrNotFound
	})
}

func (s *userFileStore) UpdatePassword(idHash, pwdHash string) error {
	return s.update(func(list []entity.User) ([]entity.User, error) {
		for i := range list {
			if list[i].IDHash == idHash {
				list[i].PwdHash = pwdHash
				return list, nil
			}
		}
		return nil, ErrNotFound
	})
}

// ReadLegacyUsers 는 이전 버전 사용자 파일을 읽기만 한다 (이전 CLI 전용). 파일이 없으면 빈 목록.
func ReadLegacyUsers(path string) ([]entity.LegacyUser, error) {
	var list []entity.LegacyUser
	if err := readJSON(path, &list); err != nil {
		return nil, err
	}
	return list, nil
}

// fileExists 는 경로에 파일이 있는지 확인한다.
func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
