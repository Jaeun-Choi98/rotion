import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { errorMessage, isAbortError } from "../api/client";
import { listWorkspaces } from "../api/workspaces";
import type { Workspace } from "../types/document";
import { useAuth } from "./useAuth";

interface WorkspaceContextValue {
  workspaces: Workspace[] | null; // null: 불러오는 중
  error: string;
  current: Workspace | null;
  select: (id: string) => void;
  reload: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const storageKey = (userId: string) => `rotion:workspace:${userId}`;

/** 사용 가능한 워크스페이스 목록과 현재 선택된 워크스페이스. 선택값은 사용자별로 localStorage 에 기억한다. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState(() => localStorage.getItem(storageKey(userId)) ?? "");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    listWorkspaces(ctrl.signal)
      .then((list) => {
        setWorkspaces(list);
        setError("");
      })
      .catch((err) => {
        if (!isAbortError(err)) setError(errorMessage(err));
      });
    return () => ctrl.abort();
  }, [attempt]);

  const select = useCallback(
    (id: string) => {
      setSelectedId(id);
      localStorage.setItem(storageKey(userId), id);
    },
    [userId],
  );

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  // 저장된 선택값이 목록에 없으면(팀에서 빠졌거나 삭제됨) 첫 번째 워크스페이스를 쓴다
  const current = useMemo(() => {
    if (!workspaces || workspaces.length === 0) return null;
    return workspaces.find((w) => w.id === selectedId) ?? workspaces[0];
  }, [workspaces, selectedId]);

  const value = useMemo(
    () => ({ workspaces, error, current, select, reload }),
    [workspaces, error, current, select, reload],
  );
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return ctx;
}
