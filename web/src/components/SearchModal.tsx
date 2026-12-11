import { useEffect, useState } from "react";
import { errorMessage, isAbortError } from "../api/client";
import { searchDocuments } from "../api/documents";
import { navigate } from "../hooks/useRoute";
import type { DocumentMeta } from "../types/document";
import { displayTitle, formatDateTime } from "../utils/format";
import { FileIcon, SearchIcon } from "./icons";
import { Modal } from "./Modal";
import styles from "./SearchModal.module.css";

interface SearchModalProps {
  workspaceId: string;
  onClose: () => void;
}

export function SearchModal({ workspaceId, onClose }: SearchModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DocumentMeta[] | null>(null);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      searchDocuments(workspaceId, query, ctrl.signal)
        .then((list) => {
          setResults(list);
          setError("");
          setActiveIndex(0);
        })
        .catch((err) => {
          if (!isAbortError(err)) setError(errorMessage(err));
        });
    }, 150);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [workspaceId, query]);

  const open = (doc: DocumentMeta) => {
    navigate(`/documents/${doc.id}`);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!results || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      open(results[activeIndex]);
    }
  };

  let body;
  if (error) {
    body = <div className={`${styles.message} ${styles.error}`}>{error}</div>;
  } else if (results === null) {
    body = <div className={styles.message}>불러오는 중...</div>;
  } else if (results.length === 0) {
    body = <div className={styles.message}>{query ? "검색 결과가 없습니다" : "페이지가 없습니다"}</div>;
  } else {
    body = (
      <ul className={styles.list} role="listbox" id="search-results" aria-label="검색 결과">
        {results.map((doc, i) => (
          <li
            key={doc.id}
            id={`search-option-${i}`}
            role="option"
            aria-selected={i === activeIndex}
            className={`${styles.item} ${i === activeIndex ? styles.itemActive : ""}`}
            onMouseEnter={() => setActiveIndex(i)}
            onClick={() => open(doc)}
          >
            <FileIcon size={14} />
            <span className="truncate" title={displayTitle(doc.title)}>
              {displayTitle(doc.title)}
            </span>
            <span className={styles.date}>{formatDateTime(doc.updatedAt)}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Modal onClose={onClose} label="페이지 검색">
      <div className={styles.inputRow}>
        <SearchIcon />
        <input
          className={styles.input}
          placeholder="페이지 제목 검색"
          aria-label="페이지 제목 검색"
          role="combobox"
          aria-expanded="true"
          aria-controls="search-results"
          aria-activedescendant={results && results.length > 0 ? `search-option-${activeIndex}` : undefined}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
        />
      </div>
      {body}
    </Modal>
  );
}
