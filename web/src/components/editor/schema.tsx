import {
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  insertOrUpdateBlockForSlashMenu,
} from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec, type DefaultReactSuggestionItem } from "@blocknote/react";
import { DiagramIcon, GlobeIcon, TagIcon } from "../icons";
import { EMBED_DEFAULT_HEIGHT, EmbedView } from "./EmbedBlock";
import { MERMAID_SAMPLE, MermaidView } from "./MermaidBlock";
import { DEFAULT_STATUS, StatusChip } from "./StatusChip";

/** Mermaid 다이어그램 블록. 코드는 props.code 에 저장한다. */
const createMermaidBlock = createReactBlockSpec(
  {
    type: "mermaid",
    propSchema: {
      code: { default: "" },
      // 보기 배율. 0 이면 블록 폭에 맞춤
      zoom: { default: 0 },
    },
    content: "none",
  },
  {
    render: ({ block, editor }) => (
      <MermaidView
        code={block.props.code}
        zoom={block.props.zoom}
        editable={editor.isEditable}
        onChange={(code) => editor.updateBlock(block, { props: { code } })}
        onZoomChange={(zoom) => editor.updateBlock(block, { props: { zoom } })}
      />
    ),
  },
);

/** 웹 페이지 임베드 블록. 다른 사이트를 링크 이동 없이 현재 페이지 안에서 보여준다. */
const createEmbedBlock = createReactBlockSpec(
  {
    type: "embed",
    // "url" 속성이 있으면 BlockNote 가 파일 블록으로 보고 파일 도구 모음(교체/다운로드)을 띄우므로 src 를 쓴다
    propSchema: {
      src: { default: "" },
      height: { default: EMBED_DEFAULT_HEIGHT },
      zoom: { default: 0 }, // 0 = 영역 폭에 맞춤
      device: { default: "desktop", values: ["desktop", "mobile"] as const },
    },
    content: "none",
  },
  {
    render: ({ block, editor }) => (
      <EmbedView
        url={block.props.src}
        height={block.props.height}
        zoom={block.props.zoom}
        device={block.props.device}
        editable={editor.isEditable}
        onChange={({ url, ...rest }) => editor.updateBlock(block, { props: url === undefined ? rest : { ...rest, src: url } })}
      />
    ),
    // Markdown/HTML 내보내기에서는 링크로 남긴다
    toExternalHTML: ({ block }) =>
      block.props.src ? (
        <p>
          <a href={block.props.src}>{block.props.src}</a>
        </p>
      ) : (
        <p />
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
    embed: createEmbedBlock(),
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

export function embedSlashItem(editor: RotionEditor): DefaultReactSuggestionItem {
  return {
    title: "웹 페이지 임베드",
    subtext: "주소를 넣어 다른 웹 페이지를 이 페이지 안에서 보기",
    aliases: ["embed", "iframe", "url", "web", "임베드", "웹", "웹페이지", "링크"],
    group: "기타",
    icon: <GlobeIcon size={18} />,
    onItemClick: () => {
      insertOrUpdateBlockForSlashMenu(editor, { type: "embed" });
    },
  };
}
