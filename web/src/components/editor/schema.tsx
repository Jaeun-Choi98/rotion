import { BlockNoteSchema, defaultBlockSpecs, insertOrUpdateBlockForSlashMenu } from "@blocknote/core";
import { createReactBlockSpec, type DefaultReactSuggestionItem } from "@blocknote/react";
import { DiagramIcon } from "../icons";
import { MERMAID_SAMPLE, MermaidView } from "./MermaidBlock";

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

export const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    mermaid: createMermaidBlock(),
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
