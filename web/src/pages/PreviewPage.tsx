import { useEffect, useState } from "react";
import { ApiError, errorMessage, isAbortError, RESULT } from "../api/client";
import { getPublishedDocument } from "../api/documents";
import { Editor } from "../components/Editor";
import type { DocumentDetail } from "../types/document";
import { displayTitle } from "../utils/format";
import { pageWidthClass } from "../utils/pageWidth";
import styles from "./DocumentPage.module.css";

/** 게시된 문서를 로그인 없이 읽기 전용으로 보여준다. */
export function PreviewPage({ docId }: { docId: string }) {
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    getPublishedDocument(docId, ctrl.signal)
      .then((d) => {
        setDoc(d);
        document.title = displayTitle(d.title);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setError(
          err instanceof ApiError && err.result === RESULT.NOT_FOUND
            ? "게시되지 않았거나 존재하지 않는 페이지입니다."
            : errorMessage(err),
        );
      });
    return () => {
      ctrl.abort();
      document.title = "Rotion";
    };
  }, [docId]);

  if (error) {
    return (
      <div className="state-message error" role="alert">
        {error}
      </div>
    );
  }
  if (!doc) return <div className="state-message">불러오는 중...</div>;

  return (
    <main className={`${styles.content} ${pageWidthClass(styles, doc.width)}`}>
      <h1 className={styles.title}>{displayTitle(doc.title)}</h1>
      <Editor initialContent={doc.content} editable={false} />
    </main>
  );
}
