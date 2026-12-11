import { BlockNoteEditor } from "@blocknote/core";
import { schema, type RotionBlock, type RotionEditor, type RotionPartialBlock } from "../components/editor/schema";

/**
 * Markdown ↔ Rotion(BlockNote 블록) 변환. BlockNote 내장 변환기를 사용하며 일부 서식은 손실된다.
 *  - ```mermaid 코드 블록 ↔ mermaid 블록
 *  - 가져오기: 맨 앞의 "# 제목"을 페이지 제목으로 사용
 */

let converter: RotionEditor | null = null;

// 화면에 붙이지 않은 변환 전용 에디터 (같은 스키마 사용)
function getConverter(): RotionEditor {
  if (!converter) converter = BlockNoteEditor.create({ schema });
  return converter;
}

function inlineText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((c: { type?: string; text?: string; content?: unknown }) =>
      c.type === "text" ? (c.text ?? "") : c.type === "link" ? inlineText(c.content) : "",
    )
    .join("");
}

function codeToMermaid(blocks: RotionBlock[]): RotionPartialBlock[] {
  return blocks.map((b) => {
    if (b.type === "codeBlock" && String(b.props.language).toLowerCase() === "mermaid") {
      return { id: b.id, type: "mermaid", props: { code: inlineText(b.content) } };
    }
    return { ...b, children: codeToMermaid(b.children) } as RotionPartialBlock;
  });
}

function mermaidToCode(blocks: RotionPartialBlock[]): RotionPartialBlock[] {
  return blocks.map((b) => {
    if (b.type === "mermaid") {
      const code = (b.props as { code?: string } | undefined)?.code ?? "";
      return { type: "codeBlock", props: { language: "mermaid" }, content: code };
    }
    return { ...b, children: b.children ? mermaidToCode(b.children) : undefined } as RotionPartialBlock;
  });
}

export interface ImportedMarkdown {
  title: string;
  blocks: RotionPartialBlock[];
}

export function markdownToDocument(markdown: string, fileName: string): ImportedMarkdown {
  const parsed = getConverter().tryParseMarkdownToBlocks(markdown.replace(/^﻿/, ""));
  let title = fileName.replace(/\.(md|markdown)$/i, "");
  let blocks = parsed;

  const first = parsed[0];
  if (first && first.type === "heading" && first.props.level === 1) {
    const headingText = inlineText(first.content).trim();
    if (headingText) {
      title = headingText;
      blocks = parsed.slice(1);
    }
  }
  return { title: title.slice(0, 200), blocks: codeToMermaid(blocks) };
}

export function documentToMarkdown(title: string, contentJson: string): string {
  let blocks: RotionPartialBlock[] = [];
  try {
    const parsed = JSON.parse(contentJson || "[]") as unknown;
    if (Array.isArray(parsed)) blocks = parsed as RotionPartialBlock[];
  } catch {
    blocks = [];
  }
  const body = blocks.length > 0 ? getConverter().blocksToMarkdownLossy(mermaidToCode(blocks)) : "";
  const heading = title.trim() ? `# ${title.trim()}\n\n` : "";
  return `${heading}${body}`.trimEnd() + "\n";
}

/** 브라우저 다운로드 */
export function downloadMarkdown(title: string, markdown: string) {
  const safe = (title.trim() || "제목 없음").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 100);
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safe}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
