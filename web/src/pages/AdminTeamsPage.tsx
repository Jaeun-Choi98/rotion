import { useEffect, useMemo, useState, type FormEvent } from "react";
import { errorMessage, isAbortError } from "../api/client";
import { createTeam, deleteTeam, listTeams, listUsers, updateTeam } from "../api/workspaces";
import { MenuIcon } from "../components/icons";
import { ConfirmModal } from "../components/Modal";
import { useToast } from "../hooks/useToast";
import { useWorkspace } from "../hooks/useWorkspace";
import type { AdminUser, Team } from "../types/document";
import styles from "./AdminTeamsPage.module.css";

interface AdminTeamsPageProps {
  sidebarCollapsed: boolean;
  openSidebar: () => void;
}

/** 관리자 전용: 팀 생성/이름 변경/팀원 지정/삭제 */
export function AdminTeamsPage({ sidebarCollapsed, openSidebar }: AdminTeamsPageProps) {
  const { reload: reloadWorkspaces } = useWorkspace();
  const { showToast } = useToast();
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    Promise.all([listTeams(ctrl.signal), listUsers(ctrl.signal)])
      .then(([t, u]) => {
        setTeams(t);
        setUsers(u);
        setError("");
      })
      .catch((err) => {
        if (!isAbortError(err)) setError(errorMessage(err));
      });
    return () => ctrl.abort();
  }, [attempt]);

  const selected = teams?.find((t) => t.id === selectedId) ?? null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setCreateError("");
    try {
      const team = await createTeam(newName, []);
      setTeams((prev) => [...(prev ?? []), team].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedId(team.id);
      setNewName("");
      reloadWorkspaces();
      showToast("팀이 생성되었습니다.");
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleSaved = (team: Team) => {
    setTeams((prev) => (prev ?? []).map((t) => (t.id === team.id ? team : t)));
    reloadWorkspaces();
  };

  const handleDeleted = (id: string) => {
    setTeams((prev) => (prev ?? []).filter((t) => t.id !== id));
    setSelectedId(null);
    reloadWorkspaces();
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
  } else if (!teams || !users) {
    body = <div className={styles.message}>불러오는 중...</div>;
  } else {
    body = (
      <div className={styles.layout}>
        <section aria-label="팀 목록">
          <form className={styles.createForm} onSubmit={handleCreate}>
            <label htmlFor="new-team" className="sr-only">
              새 팀 이름
            </label>
            <input
              id="new-team"
              className="input"
              placeholder="새 팀 이름"
              maxLength={50}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button type="submit" className="btn" disabled={creating || !newName.trim()}>
              만들기
            </button>
          </form>
          {createError && (
            <p className={`${styles.message} ${styles.error}`} role="alert">
              {createError}
            </p>
          )}
          {teams.length === 0 ? (
            <div className={styles.message}>팀이 없습니다</div>
          ) : (
            <ul className={styles.teamList}>
              {teams.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className={`${styles.teamButton} ${t.id === selectedId ? styles.teamSelected : ""}`}
                    aria-current={t.id === selectedId}
                    onClick={() => setSelectedId(t.id)}
                    title={t.name}
                  >
                    <span className="truncate">{t.name}</span>
                    <span className={styles.count}>{t.memberIds.length.toLocaleString()}명</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="팀 상세">
          {selected ? (
            <TeamEditor key={selected.id} team={selected} users={users} onSaved={handleSaved} onDeleted={handleDeleted} />
          ) : (
            <div className={styles.message}>왼쪽에서 팀을 선택하거나 새 팀을 만드세요.</div>
          )}
        </section>
      </div>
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
        <h1 className={styles.heading}>팀 관리</h1>
      </div>
      {body}
    </div>
  );
}

interface TeamEditorProps {
  team: Team;
  users: AdminUser[];
  onSaved: (team: Team) => void;
  onDeleted: (id: string) => void;
}

function TeamEditor({ team, users, onSaved, onDeleted }: TeamEditorProps) {
  const { showToast } = useToast();
  const [name, setName] = useState(team.name);
  const [members, setMembers] = useState<Set<string>>(() => new Set(team.memberIds));
  const [filter, setFilter] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const filteredUsers = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return users.filter((u) => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q));
  }, [users, filter]);

  const dirty =
    name.trim() !== team.name ||
    members.size !== team.memberIds.length ||
    team.memberIds.some((id) => !members.has(id));

  const toggle = (id: string) => {
    setMembers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const saved = await updateTeam(team.id, { name, memberIds: [...members] });
      onSaved(saved);
      showToast("저장되었습니다.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    await deleteTeam(team.id);
    onDeleted(team.id);
    showToast("팀이 삭제되었습니다.");
  };

  return (
    <form className={styles.detail} onSubmit={handleSave}>
      <div className="field">
        <label htmlFor="team-name">
          팀 이름<span className="required" aria-hidden="true">*</span>
        </label>
        <input
          id="team-name"
          className="input"
          required
          maxLength={50}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="field">
        <div className={styles.membersHeader}>
          <label htmlFor="member-filter">
            팀원 <span className="muted">({members.size.toLocaleString()}명)</span>
          </label>
          <input
            id="member-filter"
            className={`input ${styles.memberFilter}`}
            placeholder="이름 또는 아이디로 찾기"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        {users.length === 0 ? (
          <div className={styles.message}>가입한 사용자가 없습니다</div>
        ) : filteredUsers.length === 0 ? (
          <div className={styles.message}>검색 결과가 없습니다</div>
        ) : (
          <ul className={styles.memberList}>
            {filteredUsers.map((u) => (
              <li key={u.id}>
                <label className={styles.member} title={`${u.name} (${u.username})`}>
                  <input type="checkbox" checked={members.has(u.id)} onChange={() => toggle(u.id)} />
                  <span className={`${styles.memberName} truncate`}>{u.name}</span>
                  <span className="muted truncate">{u.username}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className={styles.error} role="alert" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
          {error}
        </p>
      )}

      <div className={styles.actions}>
        <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)} disabled={saving}>
          팀 삭제
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving || !dirty || !name.trim()}>
          {saving ? "저장 중..." : "저장"}
        </button>
      </div>

      {confirmDelete && (
        <ConfirmModal
          title="팀 삭제"
          message={`'${team.name}' 팀과 팀 워크스페이스의 모든 페이지가 영구 삭제됩니다. 삭제 후에는 되돌릴 수 없습니다.`}
          confirmLabel="삭제"
          danger
          onConfirm={handleDelete}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </form>
  );
}
