import { useEffect, useRef, useState } from "react";
import { archiveDocument, createDocument, listChildren } from "../api/documents";
import { errorMessage, isAbortError } from "../api/client";
import { useDocumentsRefresh } from "../hooks/useDocumentsRefresh";
import { navigate } from "../hooks/useRoute";
import { copyPage, dragState, PAGE_DRAG_TYPE, useMovePage, usePastePage } from "../hooks/usePageClipboard";
import { useToast } from "../hooks/useToast";
import type { DocumentMeta } from "../types/document";
import { displayTitle } from "../utils/format";
import { ChevronDownIcon, ChevronRightIcon, CopyIcon, FileIcon, MoreIcon, PasteIcon, PlusIcon, TrashIcon } from "./icons";
import { MenuItem, Popover } from "./Popover";
import styles from "./Sidebar.module.css";

interface DocumentListProps {
  workspaceId: string;
  parentId: string;
  level: number;
  activeId: string | null;
}

/** parentId 의 자식 문서 목록. 펼칠 때 하위 목록을 따로 불러온다. */
export function DocumentList({ workspaceId, parentId, level, activeId }: DocumentListProps) {
  const { version } = useDocumentsRefresh();
  const [docs, setDocs] = useState<DocumentMeta[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    listChildren(workspaceId, parentId, ctrl.signal)
      .then((list) => {
        setDocs(list);
        setError("");
      })
      .catch((err) => {
        if (!isAbortError(err)) setError(errorMessage(err));
      });
    return () => ctrl.abort();
  }, [workspaceId, parentId, version]);

  const indent = { paddingLeft: `${level * 12 + 12}px` };

  if (error && docs === null) {
    return (
      <div className={`${styles.treeMessage} ${styles.treeError}`} style={indent}>
        {error}
      </div>
    );
  }
  if (docs === null) {
    return (
      <div className={styles.treeMessage} style={indent}>
        불러오는 중...
      </div>
    );
  }
  if (docs.length === 0) {
    return (
      <div className={styles.treeMessage} style={indent}>
        {level === 0 ? "페이지가 없습니다" : "하위 페이지가 없습니다"}
      </div>
    );
  }

  return (
    <div role={level === 0 ? "tree" : "group"}>
      {docs.map((doc) => (
        <DocumentItem key={doc.id} doc={doc} level={level} activeId={activeId} />
      ))}
    </div>
  );
}

interface DocumentItemProps {
  doc: DocumentMeta;
  level: number;
  activeId: string | null;
}

function DocumentItem({ doc, level, activeId }: DocumentItemProps) {
  const { refresh } = useDocumentsRefresh();
  const { showToast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { copied, paste, pasting } = usePastePage();
  const movePage = useMovePage();
  const [dragging, setDragging] = useState(false);
  // 놓을 위치: 항목 위쪽 끝 = 앞, 아래쪽 끝 = 뒤, 가운데 = 하위로
  const [dropOver, setDropOver] = useState<"" | "before" | "after" | "into">("");
  const expandTimer = useRef(0);
  const active = doc.id === activeId;

  /* 끌어서 옮기기: 다른 페이지 가운데에 놓으면 하위로, 위/아래 끝에 놓으면 그 앞/뒤로 들어간다 */
  const handleDragStart = (e: React.DragEvent) => {
    e.stopPropagation();
    dragState.page = { id: doc.id, title: doc.title, parentId: doc.parentId };
    e.dataTransfer.setData(PAGE_DRAG_TYPE, doc.id);
    e.dataTransfer.effectAllowed = "move";
    setDragging(true);
  };
  const handleDragEnd = () => {
    dragState.page = null;
    setDragging(false);
  };
  const clearDropOver = () => {
    setDropOver("");
    window.clearTimeout(expandTimer.current);
    expandTimer.current = 0;
  };
  const handleDragOver = (e: React.DragEvent) => {
    const page = dragState.page;
    if (!page || !e.dataTransfer.types.includes(PAGE_DRAG_TYPE)) return;
    e.stopPropagation(); // 목록 빈 곳(최상위로 이동)으로 전달되지 않게
    // 자기 자신과 자기 하위 페이지에는 놓을 수 없다 (하위는 DOM 에서 끌고 있는 항목 안에 있다)
    const insideDragged = (e.currentTarget as HTMLElement).closest(`[data-page-id="${CSS.escape(page.id)}"]`);
    if (insideDragged) {
      e.dataTransfer.dropEffect = "none";
      if (dropOver) clearDropOver();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    // 펼친 페이지의 아래쪽 끝은 바로 아래가 하위 목록이라 "뒤"가 헷갈리므로 하위로 취급한다
    const zone: "before" | "after" | "into" = ratio < 0.3 ? "before" : ratio > 0.7 && !expanded ? "after" : "into";
    // 이미 이 페이지의 하위라면 가운데에 놓는 것은 의미가 없다
    if (zone === "into" && page.parentId === doc.id) {
      e.dataTransfer.dropEffect = "none";
      if (dropOver) clearDropOver();
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dropOver !== zone) setDropOver(zone);
    // 접힌 페이지 가운데에 잠시 머물면 펼쳐서 더 깊은 곳에도 놓을 수 있게 한다
    if (zone !== "into") {
      window.clearTimeout(expandTimer.current);
      expandTimer.current = 0;
    } else if (!expanded && !expandTimer.current) {
      expandTimer.current = window.setTimeout(() => setExpanded(true), 700);
    }
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) clearDropOver();
  };
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const zone = dropOver;
    clearDropOver();
    const page = dragState.page;
    dragState.page = null;
    if (!page || !zone) return;
    if (zone === "into") {
      if (await movePage(page, doc.id, { parentTitle: doc.title })) setExpanded(true);
    } else {
      await movePage(page, doc.parentId, zone === "before" ? { beforeId: doc.id } : { afterId: doc.id });
    }
  };
  useEffect(() => () => window.clearTimeout(expandTimer.current), []);


  const handleCopy = () => {
    setMenuOpen(false);
    copyPage({ id: doc.id, title: doc.title });
    showToast(`"${displayTitle(doc.title)}" 페이지를 복사했습니다. 붙여넣을 위치에서 붙여넣기를 선택하세요.`);
  };

  // 하위 페이지로 붙여넣는다
  const handlePaste = async () => {
    setMenuOpen(false);
    if (await paste(doc.workspaceId, doc.id)) setExpanded(true);
  };

  // 페이지 이름에 포커스가 있을 때 Ctrl/Cmd+C, Ctrl/Cmd+V
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "c") {
      e.preventDefault();
      handleCopy();
    } else if (key === "v" && copied) {
      e.preventDefault();
      void handlePaste();
    }
  };

  const handleCreateChild = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const created = await createDocument(doc.workspaceId, doc.id);
      setExpanded(true);
      refresh();
      navigate(`/documents/${created.id}`);
    } catch (err) {
      showToast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async () => {
    setMenuOpen(false);
    try {
      await archiveDocument(doc.id);
      refresh();
      showToast("휴지통으로 이동했습니다.");
      // 현재 보고 있는 문서가 휴지통으로 갔을 수 있으므로 목록 화면으로 이동
      navigate("/documents");
    } catch (err) {
      showToast(errorMessage(err), "error");
    }
  };

  return (
    <div role="treeitem" aria-expanded={expanded} aria-selected={active} data-page-id={doc.id}>
      <div
        className={`${styles.item} ${active ? styles.itemActive : ""} ${dragging ? styles.itemDragging : ""} ${
          dropOver === "into"
            ? styles.itemDropTarget
            : dropOver === "before"
              ? styles.itemDropBefore
              : dropOver === "after"
                ? styles.itemDropAfter
                : ""
        }`}
        style={{ paddingLeft: `${level * 12 + 4}px` }}
        onClick={() => navigate(`/documents/${doc.id}`)}
        draggable
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={(e) => void handleDrop(e)}
        title="끌어서 다른 페이지 가운데에 놓으면 하위로, 위·아래 끝에 놓으면 그 앞·뒤로 옮겨집니다"
      >
        <button
          type="button"
          className="icon-btn"
          aria-label={expanded ? "하위 페이지 접기" : "하위 페이지 펼치기"}
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
        >
          {expanded ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
        </button>
        <button
          type="button"
          className={styles.itemLabel}
          title={displayTitle(doc.title)}
          onKeyDown={handleKeyDown}
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/documents/${doc.id}`);
          }}
        >
          <FileIcon size={14} />
          <span className="truncate">{displayTitle(doc.title)}</span>
        </button>
        <div
          className={`${styles.itemActions} ${menuOpen ? styles.itemActionsOpen : ""}`}
          onClick={(e) => e.stopPropagation()}
        >
          <Popover
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            placement="bottomStart"
            portal
            trigger={
              <button
                type="button"
                className="icon-btn"
                aria-label="페이지 메뉴"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <MoreIcon size={14} />
              </button>
            }
          >
            <div role="menu">
              <MenuItem icon={<CopyIcon size={14} />} onClick={handleCopy}>
                복사
              </MenuItem>
              {copied && (
                <MenuItem icon={<PasteIcon size={14} />} onClick={() => void handlePaste()}>
                  {pasting ? "붙여넣는 중..." : "하위 페이지로 붙여넣기"}
                </MenuItem>
              )}
              <MenuItem icon={<TrashIcon size={14} />} onClick={handleArchive}>
                휴지통으로 이동
              </MenuItem>
            </div>
          </Popover>
          <button
            type="button"
            className="icon-btn"
            aria-label="하위 페이지 추가"
            title="하위 페이지 추가"
            onClick={handleCreateChild}
            disabled={busy}
          >
            <PlusIcon size={14} />
          </button>
        </div>
      </div>
      {expanded && (
        <DocumentList workspaceId={doc.workspaceId} parentId={doc.id} level={level + 1} activeId={activeId} />
      )}
    </div>
  );
}
