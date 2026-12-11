import { useEffect, useMemo, useState, type FormEvent } from "react";
import { errorMessage, isAbortError } from "../api/client";
import { deleteUser, listUsers, resetPassword } from "../api/workspaces";
import { MenuIcon } from "../components/icons";
import { ConfirmModal, Modal } from "../components/Modal";
import { useToast } from "../hooks/useToast";
import { useWorkspace } from "../hooks/useWorkspace";
import type { AdminUser } from "../types/document";
import { formatDateTime } from "../utils/format";
import styles from "./AdminUsersPage.module.css";

interface AdminUsersPageProps {
  sidebarCollapsed: boolean;
  openSidebar: () => void;
}

/** 관리자 전용: 사용자 목록, 비밀번호 초기화, 삭제 */
export function AdminUsersPage({ sidebarCollapsed, openSidebar }: AdminUsersPageProps) {
  const { reload: reloadWorkspaces } = useWorkspace();
  const { showToast } = useToast();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState("");
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    listUsers(ctrl.signal)
      .then((list) => {
        setUsers(list);
        setError("");
      })
      .catch((err) => {
        if (!isAbortError(err)) setError(errorMessage(err));
      });
    return () => ctrl.abort();
  }, [attempt]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (users ?? []).filter((u) => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q));
  }, [users, filter]);

  const handleDelete = async (user: AdminUser) => {
    await deleteUser(user.id);
    setUsers((prev) => (prev ?? []).filter((u) => u.id !== user.id));
    reloadWorkspaces();
    showToast("사용자가 삭제되었습니다.");
  };

  let body;
  if (error) {
    body = (
      <div className={`${styles.message} ${styles.error}`} role="alert">
        {error}{" "}
        <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
          다시 시도
        </button>
      </div>
    );
  } else if (!users) {
    body = <div className={styles.message}>불러오는 중...</div>;
  } else if (filtered.length === 0) {
    body = <div className={styles.message}>{users.length === 0 ? "가입한 사용자가 없습니다" : "검색 결과가 없습니다"}</div>;
  } else {
    body = (
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.colName}>이름</th>
            <th className={styles.colUsername}>아이디</th>
            <th className={styles.colDate}>가입일</th>
            <th className={styles.colActions}>
              <span className="sr-only">동작</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((u) => (
            <tr key={u.id}>
              <td className="truncate" title={u.name}>
                {u.name}
              </td>
              <td className="truncate muted" title={u.username}>
                {u.username}
              </td>
              <td className="muted">{formatDateTime(u.createdAt)}</td>
              <td>
                <div className={styles.actions}>
                  <button type="button" className="btn" onClick={() => setResetTarget(u)}>
                    비밀번호 초기화
                  </button>
                  <button type="button" className="btn btn-danger" onClick={() => setDeleteTarget(u)}>
                    삭제
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.topbar}>
        {sidebarCollapsed && (
          <button type="button" className="icon-btn" aria-label="사이드바 열기" onClick={openSidebar}>
            <MenuIcon />
          </button>
        )}
        <h1 className={styles.heading}>
          사용자 관리{users && <span className="muted"> ({users.length.toLocaleString()}명)</span>}
        </h1>
        <input
          className={`input ${styles.filter}`}
          placeholder="이름 또는 아이디로 찾기"
          aria-label="이름 또는 아이디로 찾기"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      {body}

      {resetTarget && <ResetPasswordModal user={resetTarget} onClose={() => setResetTarget(null)} />}
      {deleteTarget && (
        <ConfirmModal
          title="사용자 삭제"
          message={`'${deleteTarget.name} (${deleteTarget.username})' 계정을 삭제합니다. 개인 워크스페이스의 모든 페이지가 영구 삭제되고 모든 팀에서 제외됩니다. 팀 워크스페이스에 작성한 페이지는 남습니다. 삭제 후에는 되돌릴 수 없습니다.`}
          confirmLabel="삭제"
          danger
          onConfirm={() => handleDelete(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

function ResetPasswordModal({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const { showToast } = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("비밀번호는 8자 이상이어야 합니다.");
      return;
    }
    if (password !== confirm) {
      setError("비밀번호가 일치하지 않습니다.");
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword(user.id, password);
      showToast("비밀번호가 초기화되었습니다.");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <Modal onClose={onClose} labelledBy="reset-title">
      <form className={styles.form} onSubmit={handleSubmit}>
        <h2 id="reset-title" className={styles.formTitle}>
          비밀번호 초기화
        </h2>
        <p className={styles.formDesc}>
          {user.name} ({user.username})의 비밀번호를 새 값으로 바꿉니다. 해당 사용자의 기존 로그인은 모두 종료됩니다.
        </p>
        <div className="field">
          <label htmlFor="reset-password">
            새 비밀번호<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="reset-password"
            type="password"
            className="input"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            aria-describedby="reset-hint"
          />
          <span id="reset-hint" className={styles.hint}>
            8자 이상
          </span>
        </div>
        <div className="field">
          <label htmlFor="reset-password-confirm">
            새 비밀번호 확인<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="reset-password-confirm"
            type="password"
            className="input"
            autoComplete="new-password"
            required
            maxLength={128}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        {error && (
          <p className={styles.formError} role="alert">
            {error}
          </p>
        )}
        <div className={styles.formActions}>
          <button type="button" className="btn" onClick={onClose} disabled={submitting}>
            취소
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "변경 중..." : "변경"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
