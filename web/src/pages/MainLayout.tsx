import { useCallback, useEffect, useState, type ReactNode } from "react";
import { SearchModal } from "../components/SearchModal";
import { Sidebar } from "../components/Sidebar";
import { DocumentsRefreshProvider } from "../hooks/useDocumentsRefresh";
import { useWorkspace, WorkspaceProvider } from "../hooks/useWorkspace";
import styles from "./MainLayout.module.css";

interface MainLayoutProps {
  activeId: string | null;
  children: (props: { sidebarCollapsed: boolean; openSidebar: () => void }) => ReactNode;
}

export function MainLayout(props: MainLayoutProps) {
  return (
    <WorkspaceProvider>
      <DocumentsRefreshProvider>
        <LayoutInner {...props} />
      </DocumentsRefreshProvider>
    </WorkspaceProvider>
  );
}

function LayoutInner({ activeId, children }: MainLayoutProps) {
  const { current } = useWorkspace();
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const openSidebar = useCallback(() => setCollapsed(false), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);

  return (
    <>
      <div className={styles.layout}>
        {!collapsed && (
          <Sidebar activeId={activeId} onCollapse={() => setCollapsed(true)} onOpenSearch={() => setSearchOpen(true)} />
        )}
        <main className={styles.main}>{children({ sidebarCollapsed: collapsed, openSidebar })}</main>
      </div>
      {searchOpen && current && <SearchModal workspaceId={current.id} onClose={closeSearch} />}
    </>
  );
}
