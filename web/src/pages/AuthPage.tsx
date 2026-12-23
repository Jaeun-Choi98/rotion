import { useState, type FormEvent } from "react";
import * as authApi from "../api/auth";
import { errorMessage } from "../api/client";
import { useAuth } from "../hooks/useAuth";
import { navigate } from "../hooks/useRoute";
import styles from "./AuthPage.module.css";

/** 로그인. 계정은 관리자가 사용자 관리 화면에서 만든다. */
export function AuthPage() {
  const { setUser } = useAuth();
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = await authApi.login(id, password);
      setUser(user);
      navigate("/documents", true);
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <main className={styles.page}>
      <form className={styles.form} onSubmit={handleSubmit}>
        <h1 className={styles.title}>Rotion 로그인</h1>

        <div className="field">
          <label htmlFor="login-id">
            ID<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="login-id"
            className="input"
            autoComplete="username"
            required
            value={id}
            onChange={(e) => setId(e.target.value)}
            autoFocus
          />
        </div>

        <div className="field">
          <label htmlFor="password">
            비밀번호<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="password"
            type="password"
            className="input"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <button type="submit" className={`btn btn-primary ${styles.submit}`} disabled={submitting}>
          {submitting ? "로그인 중..." : "로그인"}
        </button>

        <p className={styles.switch}>계정이 없으면 관리자에게 요청하세요.</p>
      </form>
    </main>
  );
}
