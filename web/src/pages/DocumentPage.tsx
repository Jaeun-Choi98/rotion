import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, errorMessage, isAbortError, RESULT } from "../api/client";
import {
  archiveDocument,
  getDocument,
  removeDocument,
  restoreDocument,
  updateDocument,
  type UpdateDocumentBody,
} from "../api/documents";
import { Editor } from "../components/Editor";
import { CheckIcon, CopyIcon, GlobeIcon, MenuIcon, MoreIcon, TrashIcon } from "../components/icons";
import { ConfirmModal } from "../components/Modal";
import { MenuItem, Popover } from "../components/Popover";
import { useDocumentsRefresh } from "../hooks/useDocumentsRefresh";
import { navigate } from "../hooks/useRoute";
import { useToast } from "../hooks/useToast";
import type { DocumentDetail } from "../types/document";
import { displayTitle as toDisplayTitle, formatDateTime } from "../utils/format";
import styles from "./DocumentPage.module.css";

const SAVE_DELAY = 500;

type LoadState = { kind: "loading" } | { kind: "error"; message: string; notFound: boolean } | { kind: "ready" };
type SaveState = "idle" | "saving" | "saved" | "error";

interface DocumentPageProps {
  docId: string;
  sidebarCollapsed: boolean;
  openSidebar: () => void;
}

export function DocumentPage(props: DocumentPageProps) {
  // 문서가 바뀌면 상태(에디터 포함)를 완전히 새로 만든다
  return <DocumentPageInner key={props.docId} {...props} />;
}

function DocumentPageInner({ docId, sidebarCollapsed, openSidebar }: DocumentPageProps) {
  const { version, refresh } = useDocumentsRefresh();
  const { showToast } = useToast();
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [title, setTitle] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [menuOpen, setMenuOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // 저장 대기 중인 변경분. 디바운스 후 한 번에 PATCH 한다.
  const pending = useRef<UpdateDocumentBody>({});
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef<Promise<void>>(Promise.resolve());

  // 최초 로드
  useEffect(() => {
    const ctrl = new AbortController();
    getDocument(docId, ctrl.signal)
      .then((d) => {
        setDoc(d);
        setTitle(d.title);
        setLoad({ kind: "ready" });
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        const notFound = err instanceof ApiError && err.result === RESULT.NOT_FOUND;
        setLoad({ kind: "error", message: errorMessage(err), notFound });
      });
    return () => ctrl.abort();
  }, [docId, attempt]);

  // 사이드바/휴지통에서 상태가 바뀌면 보관·게시 여부만 다시 맞춘다 (에디터 내용은 유지)
  const firstVersion = useRef(version);
  useEffect(() => {
    if (version === firstVersion.current) return;
    const ctrl = new AbortController();
    getDocument(docId, ctrl.signal)
      .then((d) =>
        setDoc((prev) => (prev ? { ...prev, isArchived: d.isArchived, isPublished: d.isPublished } : prev)),
      )
      .catch((err) => {
        if (isAbortError(err)) return;
        if (err instanceof ApiError && err.result === RESULT.NOT_FOUND) {
          setLoad({ kind: "error", message: errorMessage(err), notFound: true });
        }
      });
    return () => ctrl.abort();
  }, [version, docId]);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const body = pending.current;
    if (Object.keys(body).length === 0) return saving.current;
    pending.current = {};
    setSaveState("saving");
    // 저장 요청은 순서대로 보낸다
    saving.current = saving.current.then(async () => {
      try {
        const meta = await updateDocument(docId, body);
        setDoc((prev) => (prev ? { ...prev, updatedAt: meta.updatedAt } : prev));
        setSaveState(Object.keys(pending.current).length > 0 ? "saving" : "saved");
        if (body.title !== undefined) refresh();
      } catch (err) {
        setSaveState("error");
        showToast(errorMessage(err), "error");
      }
    });
    return saving.current;
  }, [docId, refresh, showToast]);

  const schedule = useCallback(
    (patch: UpdateDocumentBody) => {
      pending.current = { ...pending.current, ...patch };
      setSaveState("saving");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DELAY);
    },
    [flush],
  );

  // 화면을 벗어날 때 남은 변경분 저장, 창을 닫을 때 저장 전이면 경고
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length > 0) {
        flush();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      flush();
    };
  }, [flush]);

  const titleRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [title, load.kind]);

  const handleContentChange = useCallback((content: string) => schedule({ content }), [schedule]);

  const handleArchive = async () => {
    setMenuOpen(false);
    try {
      await flush();
      await archiveDocument(docId);
      setDoc((prev) => (prev ? { ...prev, isArchived: true } : prev));
      refresh();
      showToast("휴지통으로 이동했습니다.");
    } catch (err) {
      showToast(errorMessage(err), "error");
    }
  };

  const handleRestore = async () => {
    try {
      await restoreDocument(docId);
      setDoc((prev) => (prev ? { ...prev, isArchived: false } : prev));
      refresh();
      showToast("복원되었습니다.");
    } catch (err) {
      showToast(errorMessage(err), "error");
    }
  };

  const handleRemove = async () => {
    await removeDocument(docId);
    refresh();
    showToast("영구 삭제되었습니다.");
    navigate("/documents", true);
  };

  const sidebarButton = sidebarCollapsed && (
    <button type="button" className="icon-btn" aria-label="사이드바 열기" onClick={openSidebar}>
      <MenuIcon />
    </button>
  );

  if (load.kind === "loading") {
    return (
      <>
        <div className={styles.navbar}>{sidebarButton}</div>
        <div className="state-message">불러오는 중...</div>
      </>
    );
  }
  if (load.kind === "error" || !doc) {
    return (
      <>
        <div className={styles.navbar}>{sidebarButton}</div>
        <div className="state-message error" role="alert">
          {load.kind === "error" ? load.message : "문서를 불러오지 못했습니다."}
          <div style={{ marginTop: "var(--space-4)" }}>
            {load.kind === "error" && load.notFound ? (
              <button type="button" className="btn" onClick={() => navigate("/documents")}>
                목록으로
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setLoad({ kind: "loading" });
                  setAttempt((n) => n + 1);
                }}
              >
                다시 시도
              </button>
            )}
          </div>
        </div>
      </>
    );
  }

  const editable = !doc.isArchived;
  const displayTitle = toDisplayTitle(title);

  return (
    <>
      <div className={styles.navbar}>
        {sidebarButton}
        <span className={`${styles.navTitle} truncate`} title={displayTitle}>
          {displayTitle}
        </span>
        <div className={styles.navRight}>
          <SaveStatus state={saveState} updatedAt={doc.updatedAt} />
          {!doc.isArchived && (
            <>
              <Popover
                open={publishOpen}
                onClose={() => setPublishOpen(false)}
                placement="bottomEnd"
                trigger={
                  <button
                    type="button"
                    className="btn btn-ghost"
                    aria-expanded={publishOpen}
                    onClick={() => setPublishOpen((v) => !v)}
                  >
                    {doc.isPublished ? <GlobeIcon size={14} className={styles.published} /> : null}
                    게시
                  </button>
                }
              >
                <PublishPanel
                  docId={docId}
                  isPublished={doc.isPublished}
                  onChange={(isPublished) => setDoc((prev) => (prev ? { ...prev, isPublished } : prev))}
                />
              </Popover>
              <Popover
                open={menuOpen}
                onClose={() => setMenuOpen(false)}
                placement="bottomEnd"
                trigger={
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="페이지 메뉴"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((v) => !v)}
                  >
                    <MoreIcon />
                  </button>
                }
              >
                <div role="menu">
                  <MenuItem icon={<TrashIcon size={14} />} onClick={handleArchive}>
                    휴지통으로 이동
                  </MenuItem>
                </div>
              </Popover>
            </>
          )}
        </div>
      </div>

      {doc.isArchived && (
        <div className={styles.banner} role="status">
          <span>이 페이지는 휴지통에 있습니다.</span>
          <button type="button" className="btn" onClick={handleRestore}>
            복원
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmRemove(true)}>
            영구 삭제
          </button>
        </div>
      )}

      <div className={styles.content}>
        <textarea
          ref={titleRef}
          className={styles.title}
          rows={1}
          placeholder="제목 없음"
          aria-label="페이지 제목"
          maxLength={200}
          value={title}
          readOnly={!editable}
          onChange={(e) => {
            const v = e.target.value.replace(/\n/g, " ");
            setTitle(v);
            schedule({ title: v });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <Editor initialContent={doc.content} editable={editable} onChange={handleContentChange} />
      </div>

      {confirmRemove && (
        <ConfirmModal
          title="영구 삭제"
          message={`'${displayTitle}' 페이지와 하위 페이지를 영구 삭제합니다. 삭제 후에는 되돌릴 수 없습니다.`}
          confirmLabel="삭제"
          danger
          onConfirm={handleRemove}
          onClose={() => setConfirmRemove(false)}
        />
      )}
    </>
  );
}

function SaveStatus({ state, updatedAt }: { state: SaveState; updatedAt: string }) {
  if (state === "saving") return <span className={styles.status}>저장 중...</span>;
  if (state === "error")
    return (
      <span className={`${styles.status} ${styles.statusError}`} role="alert">
        저장 실패
      </span>
    );
  return <span className={styles.status}>수정 {formatDateTime(updatedAt)}</span>;
}

interface PublishPanelProps {
  docId: string;
  isPublished: boolean;
  onChange: (isPublished: boolean) => void;
}

function PublishPanel({ docId, isPublished, onChange }: PublishPanelProps) {
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const urlRef = useRef<HTMLInputElement>(null);
  const url = `${window.location.origin}/preview/${docId}`;

  const toggle = async (next: boolean) => {
    setSubmitting(true);
    try {
      await updateDocument(docId, { isPublished: next });
      onChange(next);
      showToast(next ? "게시되었습니다." : "게시가 취소되었습니다.");
    } catch (err) {
      showToast(errorMessage(err), "error");
    } finally {
      setSubmitting(false);
    }
  };

  const copy = async () => {
    try {
      // 폐쇄망 http 환경에서는 clipboard API 가 없을 수 있어 execCommand 로 대체한다
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        urlRef.current?.select();
        document.execCommand("copy");
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast("복사하지 못했습니다. 주소를 직접 선택해 복사해 주세요.", "error");
    }
  };

  if (!isPublished) {
    return (
      <div className={styles.publishPanel}>
        <p className={styles.publishText}>이 페이지를 게시하면 링크가 있는 누구나 로그인 없이 읽을 수 있습니다.</p>
        <button
          type="button"
          className={`btn btn-primary ${styles.fullWidth}`}
          onClick={() => toggle(true)}
          disabled={submitting}
        >
          게시
        </button>
      </div>
    );
  }

  return (
    <div className={styles.publishPanel}>
      <p className={styles.publishText}>이 페이지는 게시 중입니다.</p>
      <div className={styles.publishRow}>
        <input
          ref={urlRef}
          className={`input ${styles.publishUrl}`}
          value={url}
          readOnly
          aria-label="공개 주소"
          onFocus={(e) => e.target.select()}
        />
        <button type="button" className="btn" onClick={copy} aria-label="공개 주소 복사">
          {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        </button>
      </div>
      <button type="button" className={`btn ${styles.fullWidth}`} onClick={() => toggle(false)} disabled={submitting}>
        게시 취소
      </button>
    </div>
  );
}
