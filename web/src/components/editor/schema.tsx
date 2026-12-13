import {
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  insertOrUpdateBlockForSlashMenu,
} from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec, type DefaultReactSuggestionItem } from "@blocknote/react";
import { DiagramIcon, TagIcon } from "../icons";
import { MERMAID_SAMPLE, MermaidView } from "./MermaidBlock";
import { DEFAULT_STATUS, StatusChip } from "./StatusChip";

/** Mermaid 다이어그램 블록. 코드는 props.code 에 저장한다. */
const createMermaidBlock = createReactBlockSpec(
  {
    type: "mermaid",
    propSchema: {
      code: { default: "" },
    },
    content: "none",
  },
  {
    render: ({ block, editor }) => (
      <MermaidView
        code={block.props.code}
        editable={editor.isEditable}
        onChange={(code) => editor.updateBlock(block, { props: { code } })}
      />
    ),
  },
);

/** 단계 표시(대기/개발/테스트/완료/디버깅). 문장이나 표 셀 안에 들어가는 인라인 칩. */
const statusInline = createReactInlineContentSpec(
  {
    type: "status",
    propSchema: {
      value: { default: DEFAULT_STATUS },
    },
    content: "none",
  },
  {
    render: ({ inlineContent, updateInlineContent, editor }) => (
      <StatusChip
        value={inlineContent.props.value}
        editable={editor.isEditable}
        onChange={(value) => updateInlineContent({ type: "status", props: { value } })}
      />
    ),
    // HTML/Markdown 내보내기에서는 단계 이름만 글자로 남긴다
    toExternalHTML: ({ inlineContent }) => <span>{inlineContent.props.value}</span>,
  },
);

export const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    mermaid: createMermaidBlock(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    status: statusInline,
  },
});

export type RotionEditor = typeof schema.BlockNoteEditor;
export type RotionBlock = typeof schema.Block;
export type RotionPartialBlock = typeof schema.PartialBlock;

export function mermaidSlashItem(editor: RotionEditor): DefaultReactSuggestionItem {
  return {
    title: "Mermaid 다이어그램",
    subtext: "순서도, 시퀀스, 간트 등 다이어그램",
    aliases: ["mermaid", "diagram", "다이어그램", "머메이드", "flowchart"],
    group: "기타",
    icon: <DiagramIcon size={18} />,
    onItemClick: () => {
      insertOrUpdateBlockForSlashMenu(editor, { type: "mermaid", props: { code: MERMAID_SAMPLE } });
    },
  };
}

export function statusSlashItem(editor: RotionEditor): DefaultReactSuggestionItem {
  return {
    title: "단계",
    subtext: "대기, 개발, 테스트, 완료, 디버깅 표시",
    aliases: ["status", "단계", "상태", "진행", "태그"],
    group: "기타",
    icon: <TagIcon size={18} />,
    onItemClick: () => {
      editor.insertInlineContent([{ type: "status", props: { value: DEFAULT_STATUS } }, " "]);
    },
  };
}
