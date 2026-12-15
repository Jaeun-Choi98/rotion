import { useRef, useState } from "react";
import { ApiError, errorMessage } from "../api/client";
import { createDocument, updateDocument } from "../api/documents";
import { useAuth } from "../hooks/useAuth";
import { useDocumentsRefresh } from "../hooks/useDocumentsRefresh";
import { navigate } from "../hooks/useRoute";
import { useToast } from "../hooks/useToast";
import {
  copyPage,
  dragState,
  PAGE_DRAG_TYPE,
  useActivePage,
  useMovePage,
  usePastePage,
} from "../hooks/usePageClipboard";
import { useWorkspace } from "../hooks/useWorkspace";
import type { Workspace } from "../types/document";
import { DocumentList } from "./DocumentTree";
import { markdownToDocument } from "../utils/markdown";
import {
  CheckIcon,
  ChevronsLeftIcon,
  CopyIcon,
  FileIcon,
  LogoutIcon,
  PasteIcon,
  PlusIcon,
  SearchIcon,
  TeamIcon,
  TrashIcon,
  UploadIcon,
  UserIcon,
} from "./icons";
import { displayTitle } from "../utils/format";
import { MenuItem, Popover } from "./Popover";
import styles from "./Sidebar.module.css";
import { TrashPanel } from "./TrashPanel";

interface SidebarProps {
  activeId: string | null;
  onCollapse: () => void;
  onOpenSearch: () => void;
}

const isMac = navigator.platform.toUpperCase().includes("MAC");
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_ZIP_BYTES = 200 * 1024 * 1024;

export function Sidebar({ activeId, onCollapse, onOpenSearch }: SidebarProps) {
  const { user, logout } = useAuth();
  const { workspaces, current, error: wsError, select, reload } = useWorkspace();
  const { copied, paste, pasting } = usePastePage();
  const activePage = useActivePage();
  const movePage = useMovePage();
  const [rootDrop, setRootDrop] = useState(false);

  const handleCopyActive = () => {
    if (!activePage) return;
    copyPage(activePage);
    showToast(`"${displayTitle(activePage.title)}" 페이지를 복사했습니다. 붙여넣을 위치에서 붙여넣기를 선택하세요.`);
  };

  // 페이지 목록의 빈 곳이나 "페이지" 머리글에 놓으면 최상위로 옮긴다
  const rootDropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      const page = dragState.page;
      if (!page || !e.dataTransfer.types.includes(PAGE_DRAG_TYPE) || page.parentId === "") return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setRootDrop(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setRootDrop(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setRootDrop(false);
      const page = dragState.page;
      dragState.page = null;
      if (page) void movePage(page, "");
    },
  };
  const { refresh } = useDocumentsRefresh();
  const { showToast } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAdmin = user?.role === "admin";

  // .md 파일과 .zip(하위 페이지/첨부 포함)을 현재 워크스페이스의 새 페이지로 가져온다 (여러 개 가능)
  const handleImport = async (files: File[]) => {
    if (!current || files.length === 0) return;
    setImporting(true);
    let imported = 0;
    let attachments = 0;
    let lastId = "";
    const failed: string[] = [];
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) {
        if (file.size > MAX_ZIP_BYTES) {
          failed.push(`${file.name} (200MB 초과)`);
          continue;
        }
        try {
          const { importZip } = await import("../utils/importZip");
          const res = await importZip(current.id, file);
          imported += res.pages;
          attachments += res.attachments;
          failed.push(...res.failed);
          if (res.firstId) lastId = res.firstId;
        } catch (err) {
          // ZIP 형식 오류(ZipError)는 그 메시지를, API 오류는 서버 메시지를 보여준다
          const reason = err instanceof Error && !(err instanceof ApiError) ? err.message : errorMessage(err);
          failed.push(`${file.name} (${reason})`);
        }
        continue;
      }
      if (file.size > MAX_IMPORT_BYTES) {
        failed.push(`${file.name} (2MB 초과)`);
        continue;
      }
      try {
        const { title, blocks } = markdownToDocument(await file.text(), file.name);
        const doc = await createDocument(current.id, "", title);
        if (blocks.length > 0) {
          await updateDocument(doc.id, { content: JSON.stringify(blocks), baseVersion: doc.version });
        }
        imported++;
        lastId = doc.id;
      } catch {
        failed.push(file.name);
      }
    }
    setImporting(false);
    if (imported > 0) {
      refresh();
      navigate(`/documents/${lastId}`);
    }
    if (failed.length > 0) {
      const done = imported > 0 ? `${imported.toLocaleString()}개 페이지를 가져왔습니다. ` : "";
      const shown = failed.slice(0, 5).join(", ") + (failed.length > 5 ? ` 외 ${(failed.length - 5).toLocaleString()}개` : "");
      showToast(`${done}가져오지 못한 파일이 있습니다: ${shown}`, "error");
    } else {
      const att = attachments > 0 ? `, 첨부 ${attachments.toLocaleString()}개` : "";
      showToast(`${imported.toLocaleString()}개 페이지${att}를 가져왔습니다.`);
    }
  };

  const handleCreate = async () => {
    if (!current) return;
    setCreating(true);
    try {
      const doc = await createDocument(current.id);
      refresh();
      navigate(`/documents/${doc.id}`);
    } catch (err) {
      showToast(errorMessage(err), "error");
    } finally {
      setCreating(false);
    }
  };

  const handleSelect = (ws: Workspace) => {
    setMenuOpen(false);
    select(ws.id);
    navigate("/documents");
  };

  const personal = (workspaces ?? []).filter((w) => w.type === "personal");
  const teams = (workspaces ?? []).filter((w) => w.type === "team");

  let switcherLabel = "불러오는 중...";
  if (wsError) switcherLabel = "워크스페이스 오류";
  else if (workspaces && !current) switcherLabel = isAdmin ? "관리자" : "워크스페이스 없음";
  else if (current) switcherLabel = workspaceLabel(current, user?.name ?? "");

  let body;
  if (wsError) {
    body = (
      <div className={`${styles.treeMessage} ${styles.treeError}`}>
        {wsError}{" "}
        <button type="button" className="btn btn-ghost" onClick={reload}>
          다시 시도
        </button>
      </div>
    );
  } else if (!workspaces) {
    body = <div className={styles.treeMessage}>불러오는 중...</div>;
  } else if (!current) {
    body = <div className={styles.treeMessage}>사용할 수 있는 워크스페이스가 없습니다</div>;
  } else {
    body = <DocumentList key={current.id} workspaceId={current.id} parentId="" level={0} activeId={activeId} />;
  }

  return (
    <aside className={styles.sidebar} aria-label="사이드바">
      <div className={styles.header}>
        <Popover
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          className={styles.switcherPanel}
          trigger={
            <button
              type="button"
              className={styles.userButton}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`워크스페이스 전환, 현재: ${switcherLabel}`}
              onClick={() => setMenuOpen((v) => !v)}
              title={switcherLabel}
            >
              <span className="truncate">{switcherLabel}</span>
            </button>
          }
        >
          <div role="menu" aria-label="워크스페이스">
            <div className={styles.menuAccount} title={user ? `${user.name} (${user.username})` : undefined}>
              <span className="truncate">{user?.name}</span>
              <span className="truncate muted">{user?.username}</span>
            </div>
            <WorkspaceGroup
              label={isAdmin ? "사용자" : "개인"}
              items={personal}
              currentId={current?.id}
              userName={user?.name ?? ""}
              onSelect={handleSelect}
            />
            <WorkspaceGroup label="팀" items={teams} currentId={current?.id} userName="" onSelect={handleSelect} />
            <div className={styles.menuDivider} />
            {isAdmin && (
              <MenuItem
                icon={<UserIcon size={14} />}
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/admin/users");
                }}
              >
                사용자 관리
              </MenuItem>
            )}
            {isAdmin && (
              <MenuItem
                icon={<TeamIcon size={14} />}
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/admin/teams");
                }}
              >
                팀 관리
              </MenuItem>
            )}
            {isAdmin && (
              <MenuItem
                icon={<FileIcon size={14} />}
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/admin/files");
                }}
              >
                첨부 파일 정리
              </MenuItem>
            )}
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
        <button type="button" className={styles.row} onClick={onOpenSearch} disabled={!current}>
          <SearchIcon size={14} />
          검색
          <kbd className={styles.shortcut}>{isMac ? "⌘K" : "Ctrl+K"}</kbd>
        </button>
        <button type="button" className={styles.row} onClick={handleCreate} disabled={creating || !current}>
          <PlusIcon size={14} />새 페이지
        </button>
        <button
          type="button"
          className={styles.row}
          onClick={() => fileInputRef.current?.click()}
          disabled={importing || !current}
          title="Markdown(.md) 파일을 새 페이지로 가져옵니다"
        >
          <UploadIcon size={14} />
          {importing ? "가져오는 중..." : "가져오기"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".md,.markdown,text/markdown,.zip,application/zip"
          multiple
          hidden
          aria-label="Markdown 파일 선택"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void handleImport(files);
          }}
        />
      </div>

      <div className={`${styles.sectionHeader} ${rootDrop ? styles.rootDrop : ""}`} {...rootDropHandlers}>
        <span className={styles.sectionLabel}>{rootDrop ? "여기에 놓으면 최상위로 이동" : "페이지"}</span>
        <span className={styles.sectionActions}>
        {activePage && current && (
          <button
            type="button"
            className={styles.pasteButton}
            aria-label={`지금 페이지 "${displayTitle(activePage.title)}" 복사`}
            title={`지금 페이지 "${displayTitle(activePage.title)}" 복사`}
            onClick={handleCopyActive}
          >
            <CopyIcon size={12} />
            복사
          </button>
        )}
        {copied && current && (
          <button
            type="button"
            className={styles.pasteButton}
            aria-label={`"${displayTitle(copied.title)}" 페이지를 최상위에 붙여넣기`}
            title={`"${displayTitle(copied.title)}" 페이지를 최상위에 붙여넣기`}
            disabled={pasting}
            onClick={() => void paste(current.id)}
          >
            <PasteIcon size={12} />
            {pasting ? "붙여넣는 중..." : "붙여넣기"}
          </button>
        )}
        </span>
      </div>
      <nav className={`${styles.tree} ${rootDrop ? styles.rootDrop : ""}`} aria-label="페이지 목록" {...rootDropHandlers}>
        {body}
      </nav>

      {current && (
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
            <TrashPanel workspaceId={current.id} activeId={activeId} onNavigate={() => setTrashOpen(false)} />
          </Popover>
        </div>
      )}
    </aside>
  );
}

/** 사이드바 상단 표시용 이름 */
export function workspaceLabel(ws: Workspace, userName: string): string {
  if (ws.type === "team") return ws.name;
  return userName && ws.name === "개인" ? `${userName}님의 Rotion` : ws.name;
}

interface WorkspaceGroupProps {
  label: string;
  items: Workspace[];
  currentId: string | undefined;
  userName: string;
  onSelect: (ws: Workspace) => void;
}

function WorkspaceGroup({ label, items, currentId, userName, onSelect }: WorkspaceGroupProps) {
  if (items.length === 0) return null;
  return (
    <>
      <div className={styles.menuLabel}>{label}</div>
      {items.map((ws) => (
        <MenuItem
          key={ws.id}
          icon={ws.id === currentId ? <CheckIcon size={14} /> : <span className={styles.menuIconSpacer} />}
          onClick={() => onSelect(ws)}
        >
          {workspaceLabel(ws, userName)}
        </MenuItem>
      ))}
    </>
  );
}
