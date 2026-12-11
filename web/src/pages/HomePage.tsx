import { useState } from "react";
import { errorMessage } from "../api/client";
import { createDocument } from "../api/documents";
import { MenuIcon, PlusIcon } from "../components/icons";
import { useAuth } from "../hooks/useAuth";
import { useDocumentsRefresh } from "../hooks/useDocumentsRefresh";
import { navigate } from "../hooks/useRoute";
import { useToast } from "../hooks/useToast";
import styles from "./HomePage.module.css";

interface HomePageProps {
  sidebarCollapsed: boolean;
  openSidebar: () => void;
}

export function HomePage({ sidebarCollapsed, openSidebar }: HomePageProps) {
  const { user } = useAuth();
  const { refresh } = useDocumentsRefresh();
  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const doc = await createDocument();
      refresh();
      navigate(`/documents/${doc.id}`);
    } catch (err) {
      showToast(errorMessage(err), "error");
      setCreating(false);
    }
  };

  return (
    <div className={styles.page}>
      {sidebarCollapsed && (
        <div className={styles.topbar}>
          <button type="button" className="icon-btn" aria-label="사이드바 열기" onClick={openSidebar}>
            <MenuIcon />
          </button>
        </div>
      )}
      <h1 className={styles.title}>{user?.name}님의 Rotion</h1>
      <p className={styles.desc}>왼쪽 목록에서 페이지를 선택하거나 새 페이지를 만드세요.</p>
      <button type="button" className="btn btn-primary" onClick={handleCreate} disabled={creating}>
        <PlusIcon size={14} />새 페이지
      </button>
    </div>
  );
}
