package cache

import (
	"sync"
	"time"
)

const (
	MaxLoginFailures = 5
	LoginLockTime    = time.Minute
)

type loginAttempt struct {
	failures    int
	lockedUntil time.Time
}

// LoginLimiter 는 같은 IP 에서 로그인에 연속 5회 실패하면 1분간 막는다.
type LoginLimiter struct {
	mu       sync.Mutex
	attempts map[string]*loginAttempt
}

func NewLoginLimiter() *LoginLimiter {
	return &LoginLimiter{attempts: map[string]*loginAttempt{}}
}

// Locked 는 지금 막혀 있는지 확인한다. 잠금 시간이 지났으면 실패 횟수를 초기화한다.
func (l *LoginLimiter) Locked(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	a, ok := l.attempts[ip]
	if !ok || a.lockedUntil.IsZero() {
		return false
	}
	if time.Now().Before(a.lockedUntil) {
		return true
	}
	delete(l.attempts, ip)
	return false
}

// Fail 은 실패를 기록한다. 연속 실패가 한도에 닿으면 잠근다.
func (l *LoginLimiter) Fail(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	// 잠금이 끝난 항목은 정리한다 (IP 가 계속 늘어나지 않게)
	for k, a := range l.attempts {
		if !a.lockedUntil.IsZero() && now.After(a.lockedUntil) {
			delete(l.attempts, k)
		}
	}
	a, ok := l.attempts[ip]
	if !ok {
		a = &loginAttempt{}
		l.attempts[ip] = a
	}
	a.failures++
	if a.failures >= MaxLoginFailures {
		a.lockedUntil = now.Add(LoginLockTime)
	}
}

// Reset 은 로그인에 성공하면 실패 횟수를 지운다.
func (l *LoginLimiter) Reset(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.attempts, ip)
}
