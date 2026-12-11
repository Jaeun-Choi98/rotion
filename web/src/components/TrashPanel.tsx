import { useEffect, useMemo, useState } from "react";
import { errorMessage, isAbortError } from "../api/client";
import { listTrash, removeDocument, restoreDocument } from "../api/documents";
import { useDocumentsRefresh } from "../hooks/useDocumentsRefresh";
import { navigate } from "../hooks/useRoute";
import { useToast } from "../hooks/useToast";
import type { DocumentMeta } from "../types/document";
import { displayTitle } from "../utils/format";
import { TrashIcon, UndoIcon } from "./icons";
import { ConfirmModal } from "./Modal";
import styles from "./TrashPanel.module.css";

interface TrashPanelProps {
  workspaceId: string;
  activeId: string | null;
  onNavigate: () => void;
}

export function TrashPanel({ workspaceId, activeId, onNavigate }: TrashPanelProps) {
  const { version, refresh } = useDocumentsRefresh();
  const { showToast } = useToast();
  const [docs, setDocs] = useState<DocumentMeta[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [removeTarget, setRemoveTarget] = useState<DocumentMeta | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    listTrash(workspaceId, ctrl.signal)
      .then((list) => {
        setDocs(list);
        setError("");
      })
      .catch((err) => {
        if (!isAbortError(err)) setError(errorMessage(err));
      });
    return () => ctrl.abort();
  }, [workspaceId, version]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (docs ?? []).filter((d) => displayTitle(d.title).toLowerCase().includes(q));
  }, [docs, query]);

  const handleRestore = async (doc: DocumentMeta) => {
    try {
      await restoreDocument(doc.id);
      refresh();
      showToast("복원되었습니다.");
    } catch (err) {
      showToast(errorMessage(err), "error");
    }
  };

  const handleRemove = async (doc: DocumentMeta) => {
    await removeDocument(doc.id);
    refresh();
    showToast("영구 삭제되었습니다.");
    if (doc.id === activeId) navigate("/documents");
  };

  let body;
  if (error && docs === null) {
    body = <div className={`${styles.message} ${styles.error}`}>{error}</div>;
  } else if (docs === null) {
    body = <div className={styles.message}>불러오는 중...</div>;
  } else if (filtered.length === 0) {
    body = <div className={styles.message}>{docs.length === 0 ? "휴지통이 비어 있습니다" : "검색 결과가 없습니다"}</div>;
  } else {
    body = (
      <ul className={styles.list} role="list" style={{ listStyle: "none", padding: 0 }}>
        {filtered.map((doc) => (
          <li key={doc.id} className={styles.item}>
            <button
              type="button"
              className={`${styles.title} truncate`}
              title={displayTitle(doc.title)}
              onClick={() => {
                navigate(`/documents/${doc.id}`);
                onNavigate();
              }}
            >
              {displayTitle(doc.title)}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`${displayTitle(doc.title)} 복원`}
              title="복원"
              onClick={() => handleRestore(doc)}
            >
              <UndoIcon size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`${displayTitle(doc.title)} 영구 삭제`}
              title="영구 삭제"
              onClick={() => setRemoveTarget(doc)}
            >
              <TrashIcon size={14} />
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className={styles.panel}>
      <input
        className={`input ${styles.search}`}
        placeholder="휴지통에서 검색"
        aria-label="휴지통에서 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />
      {body}
      {removeTarget && (
        <ConfirmModal
          title="영구 삭제"
          message={`'${displayTitle(removeTarget.title)}' 페이지와 하위 페이지를 영구 삭제합니다. 삭제 후에는 되돌릴 수 없습니다.`}
          confirmLabel="삭제"
          danger
          onConfirm={() => handleRemove(removeTarget)}
          onClose={() => setRemoveTarget(null)}
        />
      )}
    </div>
  );
}
