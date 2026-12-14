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

/** 파일/폴더 이름으로 쓸 수 없는 문자를 바꾼다 */
export function safeFileName(title: string): string {
  return (title.trim() || "제목 없음").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").slice(0, 100) || "제목 없음";
}

/** 브라우저 다운로드 */
export function downloadBlob(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadMarkdown(title: string, markdown: string) {
  downloadBlob(`${safeFileName(title)}.md`, new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
}

export interface ExportPage {
  title: string;
  /** BlockNote 블록 JSON */
  content: string;
  children: ExportPage[];
}

/**
 * 페이지 트리를 ZIP 으로 묶는다. 하위 페이지가 있는 페이지는 폴더가 되고 그 안에 자기 .md 와 하위 페이지가 들어간다.
 *   제목/제목.md, 제목/하위.md, 제목/하위2/하위2.md, 제목/하위2/손자.md ...
 * 같은 폴더에 이름이 겹치면 " (2)" 처럼 번호를 붙인다.
 */
export async function pagesToZip(root: ExportPage): Promise<Blob> {
  const { createZip } = await import("./zip");
  const encoder = new TextEncoder();
  const entries: { path: string; data: Uint8Array<ArrayBuffer> }[] = [];

  const unique = (used: Set<string>, base: string) => {
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i})`;
    used.add(name.toLowerCase());
    return name;
  };

  const walk = (page: ExportPage, dir: string, used: Set<string>) => {
    const name = unique(used, safeFileName(page.title));
    const data = encoder.encode(documentToMarkdown(page.title, page.content));
    if (page.children.length === 0) {
      entries.push({ path: `${dir}${name}.md`, data });
      return;
    }
    const folder = `${dir}${name}/`;
    entries.push({ path: `${folder}${name}.md`, data });
    // 폴더 안에서는 자기 .md 이름을 먼저 차지해 하위 페이지와 겹치지 않게 한다
    const childNames = new Set<string>([name.toLowerCase()]);
    for (const child of page.children) walk(child, folder, childNames);
  };

  walk(root, "", new Set());
  return createZip(entries);
}
