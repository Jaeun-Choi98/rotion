import { useState, type FormEvent } from "react";
import * as authApi from "../api/auth";
import { errorMessage } from "../api/client";
import { useAuth } from "../hooks/useAuth";
import { navigate } from "../hooks/useRoute";
import styles from "./AuthPage.module.css";

interface AuthPageProps {
  mode: "login" | "signup";
}

export function AuthPage({ mode }: AuthPageProps) {
  const { setUser } = useAuth();
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const isSignup = mode === "signup";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (isSignup && password !== passwordConfirm) {
      setError("비밀번호가 일치하지 않습니다.");
      return;
    }
    setSubmitting(true);
    try {
      const user = isSignup
        ? await authApi.signup(username, name, password)
        : await authApi.login(username, password);
      setUser(user);
      navigate("/documents", true);
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <main className={styles.page}>
      <form className={styles.form} onSubmit={handleSubmit} noValidate={false}>
        <h1 className={styles.title}>{isSignup ? "회원가입" : "Rotion 로그인"}</h1>

        <div className="field">
          <label htmlFor="username">
            아이디<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="username"
            className="input"
            autoComplete="username"
            required
            minLength={isSignup ? 3 : undefined}
            maxLength={32}
            pattern={isSignup ? "[a-zA-Z0-9_.\\-]{3,32}" : undefined}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
            aria-describedby={isSignup ? "username-hint" : undefined}
          />
          {isSignup && (
            <span id="username-hint" className={styles.hint}>
              영문, 숫자, _ . - 조합 3~32자
            </span>
          )}
        </div>

        {isSignup && (
          <div className="field">
            <label htmlFor="name">
              이름<span className="required" aria-hidden="true">*</span>
            </label>
            <input
              id="name"
              className="input"
              autoComplete="name"
              required
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="password">
            비밀번호<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="password"
            type="password"
            className="input"
            autoComplete={isSignup ? "new-password" : "current-password"}
            required
            minLength={isSignup ? 8 : undefined}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={isSignup ? "password-hint" : undefined}
          />
          {isSignup && (
            <span id="password-hint" className={styles.hint}>
              8자 이상
            </span>
          )}
        </div>

        {isSignup && (
          <div className="field">
            <label htmlFor="password-confirm">
              비밀번호 확인<span className="required" aria-hidden="true">*</span>
            </label>
            <input
              id="password-confirm"
              type="password"
              className="input"
              autoComplete="new-password"
              required
              value={passwordConfirm}
              onChange={(e) => setPasswordConfirm(e.target.value)}
            />
          </div>
        )}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <button type="submit" className={`btn btn-primary ${styles.submit}`} disabled={submitting}>
          {isSignup ? (submitting ? "가입 중..." : "가입") : submitting ? "로그인 중..." : "로그인"}
        </button>

        <div className={styles.switch}>
          {isSignup ? "이미 계정이 있으신가요? " : "계정이 없으신가요? "}
          <button
            type="button"
            className={styles.link}
            onClick={() => {
              setError("");
              navigate(isSignup ? "/login" : "/signup");
            }}
          >
            {isSignup ? "로그인" : "회원가입"}
          </button>
        </div>
      </form>
    </main>
  );
}
