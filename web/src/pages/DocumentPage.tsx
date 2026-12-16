import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, errorMessage, isAbortError, RESULT } from "../api/client";
import { archiveDocument, getDocument, listChildren, removeDocument, restoreDocument, type UpdateDocumentBody, updateDocument, uploadFile } from "../api/documents";
import { Editor } from "../components/Editor";
import { CheckIcon, CopyIcon, DownloadIcon, GlobeIcon, MenuIcon, MoreIcon, TrashIcon } from "../components/icons";
import { ConfirmModal } from "../components/Modal";
import { MenuItem, Popover } from "../components/Popover";
import { useDocumentsRefresh } from "../hooks/useDocumentsRefresh";
import { navigate } from "../hooks/useRoute";
import { setActivePage } from "../hooks/usePageClipboard";
import { useToast } from "../hooks/useToast";
import { useWorkspace } from "../hooks/useWorkspace";
import type { DocumentDetail, PageWidth } from "../types/document";
import { displayTitle as toDisplayTitle, formatDateTime } from "../utils/format";
import {
  documentToMarkdown,
  downloadBlob,
  downloadMarkdown,
  hasUploadedAttachments,
  pagesToZip,
  safeFileName,
  type ExportPage,
} from "../utils/markdown";
import { PAGE_WIDTH_OPTIONS, pageWidthClass } from "../utils/pageWidth";
import styles from "./DocumentPage.module.css";

const SAVE_DELAY = 500;

type LoadState = { kind: "loading" } | { kind: "error"; message: string; notFound: boolean } | { kind: "ready" };
type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";

interface DocumentPageProps {
  docId: string;
  sidebarCollapsed: boolean;
  openSidebar: () => void;
}

export function DocumentPage(props: DocumentPageProps) {
  // 문서가 바뀌거나 최신 내용을 다시 불러올 때 상태(에디터 포함)를 완전히 새로 만든다
  const [reloadKey, setReloadKey] = useState(0);
  return (
    <DocumentPageInner
      key={`${props.docId}:${reloadKey}`}
      {...props}
      onReload={() => setReloadKey((n) => n + 1)}
    />
  );
}

function DocumentPageInner({
  docId,
  sidebarCollapsed,
  openSidebar,
  onReload,
}: DocumentPageProps & { onReload: () => void }) {
  const { version, refresh } = useDocumentsRefresh();
  const { workspaces, current: currentWorkspace, select: selectWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [title, setTitle] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [menuOpen, setMenuOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  // 저장 대기 중인 변경분. 디바운스 후 한 번에 PATCH 한다.
  const pending = useRef<UpdateDocumentBody>({});
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef<Promise<void>>(Promise.resolve());
  // 서버에서 받은 마지막 버전. 제목/본문 저장 시 baseVersion 으로 보내 다른 사용자의 수정을 덮어쓰지 않게 한다.
  const versionRef = useRef(0);
  // 다른 사용자가 먼저 수정한 것이 감지되면 자동 저장을 멈춘다
  const conflictRef = useRef(false);
  const latestContent = useRef("");

  // 최초 로드
  useEffect(() => {
    const ctrl = new AbortController();
    getDocument(docId, ctrl.signal)
      .then((d) => {
        versionRef.current = d.version;
        latestContent.current = d.content;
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
        setDoc((prev) =>
          prev ? { ...prev, isArchived: d.isArchived, isPublished: d.isPublished, width: d.width } : prev,
        ),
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
    // 저장 요청은 순서대로 보낸다 (앞 요청의 응답 버전을 다음 요청의 baseVersion 으로 사용)
    saving.current = saving.current.then(async () => {
      if (conflictRef.current) return;
      try {
        const meta = await updateDocument(docId, { ...body, baseVersion: versionRef.current });
        versionRef.current = meta.version;
        setDoc((prev) => (prev ? { ...prev, updatedAt: meta.updatedAt } : prev));
        setSaveState(Object.keys(pending.current).length > 0 ? "saving" : "saved");
        if (body.title !== undefined) refresh();
      } catch (err) {
        if (err instanceof ApiError && err.result === RESULT.VERSION_CONFLICT) {
          conflictRef.current = true;
          pending.current = {};
          setSaveState("conflict");
          return;
        }
        setSaveState("error");
        showToast(errorMessage(err), "error");
      }
    });
    return saving.current;
  }, [docId, refresh, showToast]);

  const schedule = useCallback(
    (patch: UpdateDocumentBody) => {
      if (conflictRef.current) return;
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

  // 사이드바 "복사" 버튼이 지금 페이지를 복사할 수 있게 알린다 (휴지통 페이지는 복사 불가)
  const activeDocId = doc && !doc.isArchived ? doc.id : null;
  useEffect(() => {
    setActivePage(activeDocId ? { id: activeDocId, title } : null);
  }, [activeDocId, title]);
  useEffect(() => () => setActivePage(null), []);

  const titleRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [title, load.kind]);

  const handleContentChange = useCallback(
    (content: string) => {
      latestContent.current = content;
      schedule({ content });
    },
    [schedule],
  );

  // 다른 워크스페이스의 문서를 열면(검색, 링크 등) 사이드바도 그 워크스페이스로 맞춘다
  const docWorkspaceId = doc?.workspaceId;
  useEffect(() => {
    if (!docWorkspaceId || !workspaces || currentWorkspace?.id === docWorkspaceId) return;
    if (workspaces.some((w) => w.id === docWorkspaceId)) selectWorkspace(docWorkspaceId);
  }, [docWorkspaceId, workspaces, currentWorkspace, selectWorkspace]);

  // 충돌 시 내 화면의 제목/본문으로 서버 내용을 덮어쓴다
  const handleOverwrite = async () => {
    const meta = await updateDocument(docId, { title, content: latestContent.current });
    versionRef.current = meta.version;
    conflictRef.current = false;
    setDoc((prev) => (prev ? { ...prev, updatedAt: meta.updatedAt } : prev));
    setSaveState("saved");
    refresh();
    showToast("내 내용으로 저장되었습니다.");
  };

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

  // 본문 폭 변경. 바로 화면에 반영하고 실패하면 되돌린다.
  const [savingWidth, setSavingWidth] = useState(false);
  const handleWidth = async (width: PageWidth) => {
    if (!doc || doc.width === width || savingWidth) return;
    const before = doc.width;
    setDoc((prev) => (prev ? { ...prev, width } : prev));
    setSavingWidth(true);
    try {
      await updateDocument(docId, { width });
    } catch (err) {
      setDoc((prev) => (prev ? { ...prev, width: before } : prev));
      showToast(errorMessage(err), "error");
    } finally {
      setSavingWidth(false);
    }
  };

  // 이미지/영상/파일 블록 업로드. 실패 사유(크기 초과 등)는 토스트로 알린다.
  const handleUpload = useCallback(
    async (file: File) => {
      try {
        const uploaded = await uploadFile(docId, file);
        return uploaded.url;
      } catch (err) {
        showToast(errorMessage(err), "error");
        throw err;
      }
    },
    [docId, showToast],
  );

  // 화면의 최신 내용(저장 전 포함)을 .md 로 내려받는다
  // 하위 페이지나 업로드한 첨부(이미지/영상/오디오/파일)가 없으면 .md 하나, 있으면 함께 묶은 .zip 으로 내보낸다
  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setMenuOpen(false);
    if (!doc || exporting) return;
    setExporting(true);
    try {
      const children = await collectChildren(doc.workspaceId, docId);
      if (children.length === 0 && !hasUploadedAttachments(latestContent.current)) {
        downloadMarkdown(title, documentToMarkdown(title, latestContent.current));
      } else {
        // 지금 페이지는 저장 전 내용까지 반영한다
        const zip = await pagesToZip({ title, content: latestContent.current, children });
        downloadBlob(`${safeFileName(title)}.zip`, zip.blob);
        const parts = [
          children.length > 0 ? `하위 페이지 ${countPages(children).toLocaleString()}개` : "",
          zip.images > 0 ? `이미지 ${zip.images.toLocaleString()}개` : "",
          zip.files > 0 ? `첨부 파일 ${zip.files.toLocaleString()}개` : "",
        ].filter(Boolean);
        const failed =
          zip.failed > 0 ? ` 첨부 ${zip.failed.toLocaleString()}개는 받지 못해 원래 링크로 남겼습니다.` : "";
        showToast(`${parts.join(", ")}를 포함해 압축 파일로 내보냈습니다.${failed}`);
      }
    } catch (err) {
      showToast(`내보내지 못했습니다. ${errorMessage(err)}`, "error");
    } finally {
      setExporting(false);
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
      <div className={styles.page}>
        <div className={styles.navbar}>{sidebarButton}</div>
        <div className={styles.scroll}>
          <div className="state-message">불러오는 중...</div>
        </div>
      </div>
    );
  }
  if (load.kind === "error" || !doc) {
    return (
      <div className={styles.page}>
        <div className={styles.navbar}>{sidebarButton}</div>
        <div className={`${styles.scroll} state-message error`} role="alert">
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
      </div>
    );
  }

  const editable = !doc.isArchived;
  const displayTitle = toDisplayTitle(title);

  return (
    <div className={styles.page}>
      {/* 상단 바는 스크롤 영역 밖에 둔다. 끌어서 선택할 때 상단 바 위로 올리면 브라우저가 천천히 자동 스크롤한다 */}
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
                  <div className={styles.menuSection} id="page-width-label">
                    페이지 폭
                  </div>
                  <div className={styles.widthOptions} role="group" aria-labelledby="page-width-label">
                    {PAGE_WIDTH_OPTIONS.map((o) => (
                      <button
                        key={o.label}
                        type="button"
                        role="menuitemradio"
                        aria-checked={(doc.width ?? "") === o.value}
                        className={styles.widthOption}
                        disabled={savingWidth || doc.isArchived}
                        onClick={() => void handleWidth(o.value)}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  <div className={styles.menuDivider} role="separator" />
                  <MenuItem icon={<DownloadIcon size={14} />} onClick={() => void handleExport()}>
                    {exporting ? "내보내는 중..." : "Markdown으로 내보내기"}
                  </MenuItem>
                  <MenuItem icon={<TrashIcon size={14} />} onClick={handleArchive}>
                    휴지통으로 이동
                  </MenuItem>
                </div>
              </Popover>
            </>
          )}
        </div>
      </div>

      <div className={styles.scroll}>
        {saveState === "conflict" && !doc.isArchived && (
          <div className={styles.banner} role="alert">
            <span>다른 사용자가 이 페이지를 먼저 수정해 자동 저장을 멈췄습니다. 작성한 내용은 아직 저장되지 않았습니다.</span>
            <button type="button" className="btn" onClick={onReload}>
              최신 내용 불러오기
            </button>
            <button type="button" className="btn" onClick={() => setConfirmOverwrite(true)}>
              내 내용으로 덮어쓰기
            </button>
          </div>
        )}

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

        <div className={`${styles.content} ${pageWidthClass(styles, doc.width)}`}>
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
          <Editor initialContent={doc.content} editable={editable} onChange={handleContentChange} uploadFile={handleUpload} />
        </div>
      </div>

      {confirmOverwrite && (
        <ConfirmModal
          title="내 내용으로 덮어쓰기"
          message="다른 사용자가 저장한 내용이 지금 화면의 제목과 본문으로 바뀝니다. 덮어쓴 내용은 되돌릴 수 없습니다."
          confirmLabel="덮어쓰기"
          danger
          onConfirm={handleOverwrite}
          onClose={() => setConfirmOverwrite(false)}
        />
      )}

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
    </div>
  );
}

function SaveStatus({ state, updatedAt }: { state: SaveState; updatedAt: string }) {
  if (state === "saving") return <span className={styles.status}>저장 중...</span>;
  if (state === "conflict") return <span className={`${styles.status} ${styles.statusError}`}>저장 안 됨</span>;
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

/** 휴지통이 아닌 하위 페이지를 사이드바와 같은 순서로 모두 불러온다 */
async function collectChildren(workspaceId: string, parentId: string): Promise<ExportPage[]> {
  const list = await listChildren(workspaceId, parentId);
  const pages: ExportPage[] = [];
  for (const meta of list) {
    const [detail, children] = await Promise.all([getDocument(meta.id), collectChildren(workspaceId, meta.id)]);
    pages.push({ title: detail.title, content: detail.content, children });
  }
  return pages;
}

function countPages(pages: ExportPage[]): number {
  return pages.reduce((n, p) => n + 1 + countPages(p.children), 0);
}
