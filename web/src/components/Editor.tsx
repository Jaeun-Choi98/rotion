import "@blocknote/core/style.css";
import "@blocknote/ariakit/style.css";
import { filterSuggestionItems } from "@blocknote/core";
import { ko } from "@blocknote/core/locales";
import { BlockNoteView } from "@blocknote/ariakit";
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from "@blocknote/react";
import { useMemo } from "react";
import { mermaidSlashItem, schema, type RotionPartialBlock } from "./editor/schema";

interface EditorProps {
  /** BlockNote 블록 배열 JSON 문자열 ("" 이면 빈 문서) */
  initialContent: string;
  editable: boolean;
  onChange?: (content: string) => void;
}

function parseContent(content: string): RotionPartialBlock[] | undefined {
  if (!content) return undefined;
  try {
    const blocks = JSON.parse(content) as unknown;
    return Array.isArray(blocks) && blocks.length > 0 ? (blocks as RotionPartialBlock[]) : undefined;
  } catch {
    return undefined;
  }
}

/** 문서가 바뀌면 key 를 바꿔 다시 마운트해야 한다 (initialContent 는 최초 1회만 반영됨). */
export function Editor({ initialContent, editable, onChange }: EditorProps) {
  const blocks = useMemo(() => parseContent(initialContent), [initialContent]);
  const editor = useCreateBlockNote({ schema, initialContent: blocks, dictionary: ko });

  return (
    <BlockNoteView
      editor={editor}
      editable={editable}
      theme="light"
      slashMenu={false}
      onChange={() => onChange?.(JSON.stringify(editor.document))}
    >
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={async (query) =>
          filterSuggestionItems([...getDefaultReactSlashMenuItems(editor), mermaidSlashItem(editor)], query)
        }
      />
    </BlockNoteView>
  );
}
