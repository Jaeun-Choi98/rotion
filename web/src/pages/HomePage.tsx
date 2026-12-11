import { useState } from "react";
import { errorMessage } from "../api/client";
import { createDocument } from "../api/documents";
import { MenuIcon, PlusIcon } from "../components/icons";
import { workspaceLabel } from "../components/Sidebar";
import { useAuth } from "../hooks/useAuth";
import { useDocumentsRefresh } from "../hooks/useDocumentsRefresh";
import { navigate } from "../hooks/useRoute";
import { useToast } from "../hooks/useToast";
import { useWorkspace } from "../hooks/useWorkspace";
import styles from "./HomePage.module.css";

interface HomePageProps {
  sidebarCollapsed: boolean;
  openSidebar: () => void;
}

export function HomePage({ sidebarCollapsed, openSidebar }: HomePageProps) {
  const { user } = useAuth();
  const { workspaces, current, error } = useWorkspace();
  const { refresh } = useDocumentsRefresh();
  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);
  const isAdmin = user?.role === "admin";

  const handleCreate = async () => {
    if (!current) return;
    setCreating(true);
    try {
      const doc = await createDocument(current.id);
      refresh();
      navigate(`/documents/${doc.id}`);
    } catch (err) {
      showToast(errorMessage(err), "error");
      setCreating(false);
    }
  };

  let content;
  if (error) {
    content = (
      <p className={styles.desc} role="alert">
        {error}
      </p>
    );
  } else if (!workspaces) {
    content = <p className={styles.desc}>불러오는 중...</p>;
  } else if (!current) {
    content = (
      <>
        <h1 className={styles.title}>워크스페이스가 없습니다</h1>
        <p className={styles.desc}>
          {isAdmin ? "가입한 사용자나 팀이 생기면 여기에서 관리할 수 있습니다." : "관리자에게 문의해 주세요."}
        </p>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={() => navigate("/admin/teams")}>
            팀 관리
          </button>
        )}
      </>
    );
  } else {
    content = (
      <>
        <h1 className={styles.title}>{workspaceLabel(current, user?.name ?? "")}</h1>
        <p className={styles.desc}>
          {current.type === "team"
            ? "팀원들과 함께 쓰는 워크스페이스입니다. 왼쪽 목록에서 페이지를 선택하거나 새 페이지를 만드세요."
            : "왼쪽 목록에서 페이지를 선택하거나 새 페이지를 만드세요."}
        </p>
        <button type="button" className="btn btn-primary" onClick={handleCreate} disabled={creating}>
          <PlusIcon size={14} />새 페이지
        </button>
      </>
    );
  }

  return (
    <div className={styles.page}>
      {sidebarCollapsed && (
        <div className={styles.topbar}>
          <button type="button" className="icon-btn" aria-label="사이드바 열기" onClick={openSidebar}>
            <MenuIcon />
          </button>
        </div>
      )}
      {content}
    </div>
  );
}
