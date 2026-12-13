import { useCallback, useState, useSyncExternalStore } from "react";
import { errorMessage } from "../api/client";
import { copyDocument } from "../api/documents";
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
