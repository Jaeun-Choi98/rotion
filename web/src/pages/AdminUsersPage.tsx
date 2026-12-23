import { useEffect, useMemo, useState, type FormEvent } from "react";
import { errorMessage, isAbortError } from "../api/client";
import { addUser, deleteUser, listUsers, resetPassword } from "../api/workspaces";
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

// 비밀번호 길이 제한 (서버와 같음). bcrypt 는 72바이트까지만 처리하며 한글은 한 글자가 3바이트다.
const PASSWORD_MIN = 8;
const PASSWORD_MAX_BYTES = 72;
const PASSWORD_HINT = "8자 이상, 72바이트 이하 (한글은 한 글자가 3바이트)";

function passwordError(password: string, confirm: string): string {
  const bytes = new TextEncoder().encode(password).length;
  if (bytes < PASSWORD_MIN) return "비밀번호는 8자 이상이어야 합니다.";
  if (bytes > PASSWORD_MAX_BYTES) return "비밀번호가 너무 깁니다. 72바이트 이하로 입력해 주세요.";
  if (password !== confirm) return "비밀번호가 일치하지 않습니다.";
  return "";
}

/** 관리자 전용: 사용자 목록, 추가, 비밀번호 재설정, 삭제. 원래 ID 는 해시로만 저장되므로 표시하지 않는다. */
export function AdminUsersPage({ sidebarCollapsed, openSidebar }: AdminUsersPageProps) {
  const { reload: reloadWorkspaces } = useWorkspace();
  const { showToast } = useToast();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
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
    return (users ?? []).filter((u) => u.name.toLowerCase().includes(q));
  }, [users, filter]);

  const handleDelete = async (user: AdminUser) => {
    await deleteUser(user.idHash);
    setUsers((prev) => (prev ?? []).filter((u) => u.idHash !== user.idHash));
    reloadWorkspaces();
    showToast("사용자가 삭제되었습니다.");
  };

  const handleAdded = (user: AdminUser) => {
    // 서버 정렬과 같게 이름순으로 넣는다
    setUsers((prev) =>
      [...(prev ?? []), user].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())),
    );
    reloadWorkspaces();
    showToast("사용자가 추가되었습니다.");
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
    body = <div className={styles.message}>{users.length === 0 ? "사용자가 없습니다" : "검색 결과가 없습니다"}</div>;
  } else {
    body = (
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.colName}>이름</th>
            <th className={styles.colDate}>추가일</th>
            <th className={styles.colActions}>
              <span className="sr-only">동작</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((u) => (
            <tr key={u.idHash}>
              <td className="truncate" title={u.name}>
                {u.name}
              </td>
              <td className="muted">{formatDateTime(u.createdAt)}</td>
              <td>
                <div className={styles.actions}>
                  <button type="button" className="btn" onClick={() => setResetTarget(u)}>
                    비밀번호 재설정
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
          placeholder="이름으로 찾기"
          aria-label="이름으로 찾기"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
          사용자 추가
        </button>
      </div>
      {body}

      {adding && <AddUserModal onAdded={handleAdded} onClose={() => setAdding(false)} />}
      {resetTarget && <ResetPasswordModal user={resetTarget} onClose={() => setResetTarget(null)} />}
      {deleteTarget && (
        <ConfirmModal
          title="사용자 삭제"
          message={`'${deleteTarget.name}' 계정을 삭제합니다. 이 사용자의 로그인은 즉시 종료됩니다. 개인 워크스페이스의 모든 페이지가 영구 삭제되고 모든 팀에서 제외됩니다. 팀 워크스페이스에 작성한 페이지는 남습니다. 삭제 후에는 되돌릴 수 없습니다.`}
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
    const invalid = passwordError(password, confirm);
    if (invalid) {
      setError(invalid);
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword(user.idHash, password);
      showToast("비밀번호가 재설정되었습니다.");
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
          비밀번호 재설정
        </h2>
        <p className={styles.formDesc}>
          {user.name}의 비밀번호를 새 값으로 바꿉니다. 기존 비밀번호는 복구할 수 없으며, 해당 사용자의 기존 로그인은 모두 종료됩니다.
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
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            aria-describedby="reset-hint"
          />
          <span id="reset-hint" className={styles.hint}>
            {PASSWORD_HINT}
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

function AddUserModal({ onAdded, onClose }: { onAdded: (user: AdminUser) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !id.trim()) {
      setError("이름과 ID를 입력해 주세요.");
      return;
    }
    const invalid = passwordError(password, confirm);
    if (invalid) {
      setError(invalid);
      return;
    }
    setSubmitting(true);
    try {
      const user = await addUser(name.trim(), id, password);
      onAdded(user);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <Modal onClose={onClose} labelledBy="add-user-title">
      <form className={styles.form} onSubmit={handleSubmit}>
        <h2 id="add-user-title" className={styles.formTitle}>
          사용자 추가
        </h2>
        <p className={styles.formDesc}>ID는 해시로만 저장되어 추가한 뒤에는 다시 볼 수 없습니다. 사용자에게 직접 알려 주세요.</p>
        <div className="field">
          <label htmlFor="add-name">
            이름<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="add-name"
            className="input"
            autoComplete="off"
            required
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="add-id">
            ID<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="add-id"
            className="input"
            autoComplete="off"
            required
            value={id}
            onChange={(e) => setId(e.target.value)}
            aria-describedby="add-id-hint"
          />
          <span id="add-id-hint" className={styles.hint}>
            대소문자와 앞뒤 공백은 구분하지 않습니다
          </span>
        </div>
        <div className="field">
          <label htmlFor="add-password">
            비밀번호<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="add-password"
            type="password"
            className="input"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby="add-password-hint"
          />
          <span id="add-password-hint" className={styles.hint}>
            {PASSWORD_HINT}
          </span>
        </div>
        <div className="field">
          <label htmlFor="add-password-confirm">
            비밀번호 확인<span className="required" aria-hidden="true">*</span>
          </label>
          <input
            id="add-password-confirm"
            type="password"
            className="input"
            autoComplete="new-password"
            required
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
            {submitting ? "추가 중..." : "추가"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
