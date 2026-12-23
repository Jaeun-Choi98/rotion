// Package cache 는 서버 메모리에만 두는 데이터(로그인 세션, 로그인 실패 횟수)를 관리한다.
// 서버를 다시 시작하면 모두 사라진다.
package cache

import (
	"crypto/rand"
	"encoding/base64"
	"sync"
	"time"
)

const tokenBytes = 32

type Session struct {
	UserID    string
	IsAdmin   bool
	ExpiresAt time.Time
}

// SessionStore 는 로그인 세션을 메모리에 보관한다. 토큰은 crypto/rand 로 만든 32바이트 값이다.
type SessionStore struct {
	ttl      time.Duration
	mu       sync.Mutex
	sessions map[string]Session
}

func NewSessionStore(ttl time.Duration) *SessionStore {
	return &SessionStore{ttl: ttl, sessions: map[string]Session{}}
}

func (s *SessionStore) TTL() time.Duration { return s.ttl }

// Create 는 새 세션을 만들고 토큰을 돌려준다.
func (s *SessionStore) Create(userID string, isAdmin bool) (string, error) {
	b := make([]byte, tokenBytes)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	token := base64.RawURLEncoding.EncodeToString(b)
	now := time.Now()

	s.mu.Lock()
	defer s.mu.Unlock()
	// 만료된 세션은 새 세션을 만들 때 함께 정리한다
	for t, sess := range s.sessions {
		if now.After(sess.ExpiresAt) {
			delete(s.sessions, t)
		}
	}
	s.sessions[token] = Session{UserID: userID, IsAdmin: isAdmin, ExpiresAt: now.Add(s.ttl)}
	return token, nil
}

// Get 은 유효한 세션을 돌려준다. 만료됐으면 지우고 false.
func (s *SessionStore) Get(token string) (Session, bool) {
	if token == "" {
		return Session{}, false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	sess, ok := s.sessions[token]
	if !ok {
		return Session{}, false
	}
	if time.Now().After(sess.ExpiresAt) {
		delete(s.sessions, token)
		return Session{}, false
	}
	return sess, true
}

func (s *SessionStore) Delete(token string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.sessions, token)
}

// DeleteUser 는 사용자의 모든 세션을 끊는다 (사용자 삭제, 비밀번호 재설정).
func (s *SessionStore) DeleteUser(userID string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	n := 0
	for t, sess := range s.sessions {
		if !sess.IsAdmin && sess.UserID == userID {
			delete(s.sessions, t)
			n++
		}
	}
	return n
}
