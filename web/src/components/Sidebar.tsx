import { useState } from "react";
import { errorMessage } from "../api/client";
import { createDocument } from "../api/documents";
import { useAuth } from "../hooks/useAuth";
import { useDocumentsRefresh } from "../hooks/useDocumentsRefresh";
import { navigate } from "../hooks/useRoute";
import { useToast } from "../hooks/useToast";
import { DocumentList } from "./DocumentTree";
import { ChevronsLeftIcon, LogoutIcon, PlusIcon, SearchIcon, TrashIcon } from "./icons";
import { MenuItem, Popover } from "./Popover";
import styles from "./Sidebar.module.css";
import { TrashPanel } from "./TrashPanel";

interface SidebarProps {
  activeId: string | null;
  onCollapse: () => void;
  onOpenSearch: () => void;
}

const isMac = navigator.platform.toUpperCase().includes("MAC");

export function Sidebar({ activeId, onCollapse, onOpenSearch }: SidebarProps) {
  const { user, logout } = useAuth();
  const { refresh } = useDocumentsRefresh();
  const { showToast } = useToast();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const doc = await createDocument();
      refresh();
      navigate(`/documents/${doc.id}`);
    } catch (err) {
      showToast(errorMessage(err), "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <aside className={styles.sidebar} aria-label="사이드바">
      <div className={styles.header}>
        <Popover
          open={userMenuOpen}
          onClose={() => setUserMenuOpen(false)}
          trigger={
            <button
              type="button"
              className={styles.userButton}
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen((v) => !v)}
              title={user ? `${user.name} (${user.username})` : undefined}
            >
              <span className="truncate">{user?.name}님의 Rotion</span>
            </button>
          }
        >
          <div role="menu">
            <MenuItem icon={<LogoutIcon size={14} />} onClick={logout}>
              로그아웃
            </MenuItem>
          </div>
        </Popover>
        <button type="button" className="icon-btn" aria-label="사이드바 접기" title="사이드바 접기" onClick={onCollapse}>
          <ChevronsLeftIcon />
        </button>
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.row} onClick={onOpenSearch}>
          <SearchIcon size={14} />
          검색
          <kbd className={styles.shortcut}>{isMac ? "⌘K" : "Ctrl+K"}</kbd>
        </button>
        <button type="button" className={styles.row} onClick={handleCreate} disabled={creating}>
          <PlusIcon size={14} />새 페이지
        </button>
      </div>

      <div className={styles.sectionLabel}>페이지</div>
      <nav className={styles.tree} aria-label="페이지 목록">
        <DocumentList parentId="" level={0} activeId={activeId} />
      </nav>

      <div className={styles.footer}>
        <Popover
          open={trashOpen}
          onClose={() => setTrashOpen(false)}
          placement="rightEnd"
          trigger={
            <button
              type="button"
              className={styles.row}
              aria-expanded={trashOpen}
              onClick={() => setTrashOpen((v) => !v)}
            >
              <TrashIcon size={14} />
              휴지통
            </button>
          }
        >
          <TrashPanel activeId={activeId} onNavigate={() => setTrashOpen(false)} />
        </Popover>
      </div>
    </aside>
  );
}
