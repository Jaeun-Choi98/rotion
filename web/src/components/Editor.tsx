import "@blocknote/core/style.css";
import "@blocknote/ariakit/style.css";
import { filterSuggestionItems } from "@blocknote/core";
import { ko } from "@blocknote/core/locales";
import { BlockNoteView } from "@blocknote/ariakit";
import {
  FilePanelController,
  getDefaultReactSlashMenuItems,
  SideMenu,
  SideMenuController,
  SuggestionMenuController,
  useCreateBlockNote,
} from "@blocknote/react";
import { useMemo } from "react";
import { RotionDragHandleMenu } from "./editor/BlockClipboard";
import { RotionFilePanel } from "./editor/FilePanel";
import { embedSlashItem, mermaidSlashItem, statusSlashItem, schema, type RotionPartialBlock } from "./editor/schema";

interface EditorProps {
  /** BlockNote 블록 배열 JSON 문자열 ("" 이면 빈 문서) */
  initialContent: string;
  editable: boolean;
  onChange?: (content: string) => void;
  /** 이미지/영상/파일 블록 업로드. 업로드된 파일의 URL 을 돌려준다. 없으면 업로드 탭이 표시되지 않는다. */
  uploadFile?: (file: File) => Promise<string>;
}

interface StoredBlock {
  type?: string;
  props?: Record<string, unknown>;
  children?: StoredBlock[];
}

/** 이전 버전에서 저장한 임베드 블록(props.url)을 props.src 로 옮긴다 */
function migrateBlocks(blocks: StoredBlock[]) {
  for (const b of blocks) {
    if (b.type === "embed" && b.props && typeof b.props.url === "string" && !b.props.src) {
      b.props.src = b.props.url;
      delete b.props.url;
    }
    if (Array.isArray(b.children)) migrateBlocks(b.children);
  }
}

function parseContent(content: string): RotionPartialBlock[] | undefined {
  if (!content) return undefined;
  try {
    const blocks = JSON.parse(content) as unknown;
    if (!Array.isArray(blocks) || blocks.length === 0) return undefined;
    migrateBlocks(blocks as StoredBlock[]);
    return blocks as RotionPartialBlock[];
  } catch {
    return undefined;
  }
}

/** 문서가 바뀌면 key 를 바꿔 다시 마운트해야 한다 (initialContent 는 최초 1회만 반영됨). */
export function Editor({ initialContent, editable, onChange, uploadFile }: EditorProps) {
  const blocks = useMemo(() => parseContent(initialContent), [initialContent]);
  const editor = useCreateBlockNote({ schema, initialContent: blocks, dictionary: ko, uploadFile });

  return (
    <BlockNoteView
      editor={editor}
      editable={editable}
      theme="light"
      slashMenu={false}
      filePanel={false}
      sideMenu={false}
      onChange={() => onChange?.(JSON.stringify(editor.document))}
    >
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={async (query) =>
          filterSuggestionItems([...getDefaultReactSlashMenuItems(editor), statusSlashItem(editor), embedSlashItem(editor), mermaidSlashItem(editor)], query)
        }
      />
      <FilePanelController filePanel={RotionFilePanel} />
      <SideMenuController sideMenu={(props) => <SideMenu {...props} dragHandleMenu={RotionDragHandleMenu} />} />
    </BlockNoteView>
  );
}
