import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

// 문서 생성/수정/삭제 후 사이드바 트리·휴지통 등을 다시 불러오기 위한 신호
interface RefreshContextValue {
  version: number;
  refresh: () => void;
}

const RefreshContext = createContext<RefreshContextValue | null>(null);

export function DocumentsRefreshProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const value = useMemo(() => ({ version, refresh }), [version, refresh]);
  return <RefreshContext.Provider value={value}>{children}</RefreshContext.Provider>;
}

export function useDocumentsRefresh(): RefreshContextValue {
  const ctx = useContext(RefreshContext);
  if (!ctx) throw new Error("useDocumentsRefresh must be used within DocumentsRefreshProvider");
  return ctx;
}
