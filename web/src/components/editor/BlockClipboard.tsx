import { SideMenuExtension } from "@blocknote/core/extensions";
import {
  BlockColorsItem,
  DragHandleMenu,
  RemoveBlockItem,
  TableColumnHeaderItem,
  TableRowHeaderItem,
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
  useExtensionState,
} from "@blocknote/react";
import { useSyncExternalStore, type ReactNode } from "react";
import { useToast } from "../../hooks/useToast";
import type { RotionEditor, RotionPartialBlock } from "./schema";

/**
 * 블록 메뉴(블록 왼쪽 ⋮⋮)의 복사 / 아래에 붙여넣기.
 * 복사한 블록은 탭 안에 보관해 다른 페이지에도 붙여넣을 수 있다 (사용자 정의 블록 포함 그대로).
 * 같은 내용을 시스템 클립보드에도 넣어 다른 프로그램이나 Ctrl+V 로도 붙여넣을 수 있게 한다.
 */

let copied: RotionPartialBlock[] | null = null;
const listeners = new Set<() => void>();

function setCopied(blocks: RotionPartialBlock[]) {
  copied = blocks;
  listeners.forEach((l) => l());
}

function useCopiedBlocks() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => copied,
  );
}

/** 붙여넣을 때 새 블록으로 만들어지도록 id 를 뺀 사본 */
function withoutIds(blocks: unknown[]): RotionPartialBlock[] {
  return blocks.map((b) => {
    const { id: _id, children, ...rest } = b as { id?: string; children?: unknown[] };
    void _id;
    return { ...rest, children: withoutIds(children ?? []) } as RotionPartialBlock;
  });
}

/**
 * 시스템 클립보드에 HTML 과 Markdown 텍스트를 넣는다.
 * http(폐쇄망) 에서는 navigator.clipboard 를 쓸 수 없어 copy 이벤트 방식으로 넣는다. 실패해도 무시한다.
 */
function writeSystemClipboard(html: string, text: string) {
  const onCopy = (e: ClipboardEvent) => {
    e.preventDefault();
    e.clipboardData?.setData("text/html", html);
    e.clipboardData?.setData("text/plain", text);
  };
  document.addEventListener("copy", onCopy, { once: true, capture: true });
  try {
    document.execCommand("copy");
  } catch {
    /* 시스템 클립보드는 보조 수단 */
  } finally {
    document.removeEventListener("copy", onCopy, { capture: true });
  }
}

/** 메뉴를 연 블록. 그 블록이 여러 블록 선택에 포함돼 있으면 선택한 블록 전체 */
function useTargetBlocks(editor: RotionEditor) {
  const block = useExtensionState(SideMenuExtension, { editor, selector: (s) => s?.block });
  const targets = () => {
    if (!block) return [];
    const selected = editor.getSelection()?.blocks;
    return selected && selected.some((b) => b.id === block.id) ? selected : [block];
  };
  return { block, targets };
}

function CopyBlockItem({ children }: { children: ReactNode }) {
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor() as unknown as RotionEditor;
  const { block, targets } = useTargetBlocks(editor);
  const { showToast } = useToast();
  if (!block) return null;
  return (
    <Components.Generic.Menu.Item
      className="bn-menu-item"
      onClick={() => {
        const blocks = targets();
        const clean = withoutIds(JSON.parse(JSON.stringify(blocks)) as unknown[]);
        setCopied(clean);
        try {
          writeSystemClipboard(editor.blocksToHTMLLossy(clean), editor.blocksToMarkdownLossy(clean));
        } catch {
          /* 변환 실패 시 탭 안 복사만 */
        }
        showToast(blocks.length > 1 ? `블록 ${blocks.length.toLocaleString()}개를 복사했습니다.` : "블록을 복사했습니다.");
      }}
    >
      {children}
    </Components.Generic.Menu.Item>
  );
}

function PasteBlockItem({ children }: { children: ReactNode }) {
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor() as unknown as RotionEditor;
  const { block } = useTargetBlocks(editor);
  const blocks = useCopiedBlocks();
  if (!block || !blocks || !editor.isEditable) return null;
  return (
    <Components.Generic.Menu.Item
      className="bn-menu-item"
      onClick={() => {
        // 같은 내용을 여러 번 붙여넣을 수 있도록 매번 새 사본을 넣는다
        editor.insertBlocks(withoutIds(JSON.parse(JSON.stringify(blocks)) as unknown[]), block, "after");
      }}
    >
      {children}
    </Components.Generic.Menu.Item>
  );
}

/** 기본 메뉴(삭제/색깔/표 제목)에 복사, 아래에 붙여넣기를 더한 블록 메뉴 */
export function RotionDragHandleMenu() {
  const dict = useDictionary();
  return (
    <DragHandleMenu>
      <CopyBlockItem>복사</CopyBlockItem>
      <PasteBlockItem>아래에 붙여넣기</PasteBlockItem>
      <RemoveBlockItem>{dict.drag_handle.delete_menuitem}</RemoveBlockItem>
      <BlockColorsItem>{dict.drag_handle.colors_menuitem}</BlockColorsItem>
      <TableRowHeaderItem>{dict.drag_handle.header_row_menuitem}</TableRowHeaderItem>
      <TableColumnHeaderItem>{dict.drag_handle.header_column_menuitem}</TableColumnHeaderItem>
    </DragHandleMenu>
  );
}
