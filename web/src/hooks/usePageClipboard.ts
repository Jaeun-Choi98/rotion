import { useCallback, useState, useSyncExternalStore } from "react";
import { errorMessage } from "../api/client";
import { copyDocument, moveDocument } from "../api/documents";
import { displayTitle } from "../utils/format";
import { useDocumentsRefresh } from "./useDocumentsRefresh";
import { navigate } from "./useRoute";
import { useToast } from "./useToast";

/** 사이드바에서 복사한 페이지. 붙여넣기 전까지 유지되고, 탭을 닫으면 사라진다. */
export interface CopiedPage {
  id: string;
  title: string;
}

const STORAGE_KEY = "rotion.copiedPage";
const listeners = new Set<() => void>();

function load(): CopiedPage | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CopiedPage) : null;
  } catch {
    return null;
  }
}

let current: CopiedPage | null = load();

export function copyPage(page: CopiedPage) {
  current = page;
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(page));
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 화면 이동/워크스페이스 전환과 상관없이 같은 값을 보도록 모듈 단위로 보관한다. */
export function useCopiedPage(): CopiedPage | null {
  return useSyncExternalStore(subscribe, () => current);
}

/** 복사한 페이지를 workspaceId 의 parentId 아래(비면 최상위)에 붙여넣는다. 성공하면 복사본으로 이동한다. */
export function usePastePage() {
  const copied = useCopiedPage();
  const { refresh } = useDocumentsRefresh();
  const { showToast } = useToast();
  const [pasting, setPasting] = useState(false);

  const paste = useCallback(
    async (workspaceId: string, parentId = ""): Promise<boolean> => {
      if (!copied || pasting) return false;
      setPasting(true);
      try {
        const created = await copyDocument(copied.id, workspaceId, parentId);
        refresh();
        showToast(`"${displayTitle(copied.title)}" 페이지를 붙여넣었습니다.`);
        navigate(`/documents/${created.id}`);
        return true;
      } catch (err) {
        showToast(errorMessage(err), "error");
        return false;
      } finally {
        setPasting(false);
      }
    },
    [copied, pasting, refresh, showToast],
  );

  return { copied, paste, pasting };
}

/* ---------- 지금 열려 있는 페이지 (사이드바 "복사" 버튼용) ---------- */

let activePage: CopiedPage | null = null;
const activeListeners = new Set<() => void>();

/** 문서 화면에서 열린 페이지와 제목을 알린다. 화면을 떠나면 null. */
export function setActivePage(page: CopiedPage | null) {
  if (activePage?.id === page?.id && activePage?.title === page?.title) return;
  activePage = page;
  activeListeners.forEach((l) => l());
}

export function useActivePage(): CopiedPage | null {
  return useSyncExternalStore(
    (l) => {
      activeListeners.add(l);
      return () => activeListeners.delete(l);
    },
    () => activePage,
  );
}

/* ---------- 끌어서 옮기기 ---------- */

/** 지금 끌고 있는 페이지. dragover 중에는 dataTransfer 값을 읽을 수 없어 따로 둔다. */
export const dragState: { page: (CopiedPage & { parentId: string }) | null } = { page: null };
export const PAGE_DRAG_TYPE = "application/x-rotion-page";

export interface MoveOptions {
  /** 안내 문구용 부모 제목 */
  parentTitle?: string;
  /** 이 형제 페이지 앞에 놓는다 */
  beforeId?: string;
  /** 이 형제 페이지 뒤에 놓는다 */
  afterId?: string;
}

/** 페이지를 parentId 아래(비면 최상위)로 옮긴다. beforeId/afterId 를 주면 그 자리에 놓는다. 성공하면 true. */
export function useMovePage() {
  const { refresh } = useDocumentsRefresh();
  const { showToast } = useToast();

  return useCallback(
    async (page: CopiedPage & { parentId: string }, parentId: string, opts: MoveOptions = {}): Promise<boolean> => {
      const positioned = Boolean(opts.beforeId || opts.afterId);
      if (page.id === parentId || (page.parentId === parentId && !positioned)) return false;
      try {
        await moveDocument(page.id, parentId, { beforeId: opts.beforeId, afterId: opts.afterId });
        refresh();
        if (page.parentId === parentId) {
          showToast(`"${displayTitle(page.title)}" 페이지의 순서를 바꿨습니다.`);
        } else {
          const where = !parentId
            ? "최상위로"
            : opts.parentTitle !== undefined
              ? `"${displayTitle(opts.parentTitle)}" 아래로`
              : "새 위치로";
          showToast(`"${displayTitle(page.title)}" 페이지를 ${where} 옮겼습니다.`);
        }
        return true;
      } catch (err) {
        showToast(errorMessage(err), "error");
        return false;
      }
    },
    [refresh, showToast],
  );
}
