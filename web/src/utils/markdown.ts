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

export interface ZipResult {
  blob: Blob;
  /** 압축 파일에 넣은 이미지 수 */
  images: number;
  /** 압축 파일에 넣은 영상/오디오/파일 첨부 수 */
  files: number;
  /** 받지 못해 링크로 남긴 첨부 수 */
  failed: number;
}

const FILE_URL_PREFIX = "/api/files/";
const BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

type AnyBlock = { type?: string; props?: Record<string, unknown>; children?: AnyBlock[] };

function parseBlocks(contentJson: string): AnyBlock[] {
  try {
    const parsed = JSON.parse(contentJson || "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as AnyBlock[]) : [];
  } catch {
    return [];
  }
}

/** 첨부를 담는 블록 종류 (이미지/영상/오디오/파일) */
const ATTACHMENT_BLOCKS = new Set(["image", "video", "audio", "file"]);

interface FoundAttachment {
  /** 블록에 기록된 원래 파일 이름 */
  name: string;
  isImage: boolean;
}

/** Rotion 에 업로드된 첨부 블록 (url → 이름/종류) */
function uploadedAttachments(blocks: AnyBlock[], found = new Map<string, FoundAttachment>()): Map<string, FoundAttachment> {
  for (const b of blocks) {
    const url = b.props?.url;
    if (ATTACHMENT_BLOCKS.has(b.type ?? "") && typeof url === "string" && url.startsWith(FILE_URL_PREFIX) && !found.has(url)) {
      found.set(url, { name: typeof b.props?.name === "string" ? b.props.name : "", isImage: b.type === "image" });
    }
    if (b.children?.length) uploadedAttachments(b.children, found);
  }
  return found;
}

/** 페이지 본문에 업로드한 첨부(이미지/영상/오디오/파일)가 있는지 (압축 파일로 내보낼지 판단) */
export function hasUploadedAttachments(contentJson: string): boolean {
  return uploadedAttachments(parseBlocks(contentJson)).size > 0;
}

function rewriteAttachmentUrls(blocks: AnyBlock[], map: Map<string, string>): AnyBlock[] {
  return blocks.map((b) => {
    const url = b.props?.url;
    const next: AnyBlock = { ...b };
    if (ATTACHMENT_BLOCKS.has(b.type ?? "") && typeof url === "string" && map.has(url)) {
      next.props = { ...b.props, url: map.get(url) };
    }
    if (b.children?.length) next.children = rewriteAttachmentUrls(b.children, map);
    return next;
  });
}

/** Content-Disposition 의 파일 이름 (filename*=UTF-8''... 우선) */
function dispositionName(header: string | null): string {
  if (!header) return "";
  const star = /filename\*=(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* 아래로 */
    }
  }
  const plain = /filename="?([^";]+)"?/.exec(header);
  return plain ? plain[1].trim() : "";
}

/** 확장자를 살려서 파일 이름을 정리한다 */
function safeAttachmentName(name: string, fallback: string): string {
  const m = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/.exec(name.trim());
  const base = (m?.[1] ?? "").trim();
  const ext = m?.[2] ?? "";
  return `${safeFileName(base || fallback).slice(0, 80)}${ext.toLowerCase()}`;
}

/** 같은 폴더 안에서 겹치지 않는 이름 ("a.png" → "a (2).png") */
function uniqueName(used: Set<string>, name: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let candidate = name;
  for (let i = 2; used.has(candidate.toLowerCase()); i++) candidate = `${base} (${i})${ext}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * 페이지 트리를 ZIP 으로 묶는다. 맨 위 페이지와 하위 페이지가 있는 페이지는 폴더가 되고 그 안에 자기 .md 와 하위 페이지가 들어간다.
 * 업로드한 첨부(이미지/영상/오디오/파일)는 .md 옆의 "<이름>_files/" 폴더에 넣고 본문 링크를 상대 경로로 바꾼다.
 *   제목/제목.md, 제목/제목_files/그림.png, 제목/하위.md, 제목/하위_files/..., 제목/하위2/하위2.md ...
 * 같은 폴더에 이름이 겹치면 " (2)" 처럼 번호를 붙인다. 받지 못한 첨부는 원래 링크(/api/files/...)로 남긴다.
 */
export async function pagesToZip(root: ExportPage): Promise<ZipResult> {
  const { createZip } = await import("./zip");
  const encoder = new TextEncoder();
  const entries: { path: string; data: Uint8Array<ArrayBuffer> }[] = [];
  let images = 0;
  let files = 0;
  let failed = 0;

  // 같은 첨부가 여러 페이지에 있어도 한 번만 받는다
  const downloaded = new Map<string, Promise<{ data: Uint8Array<ArrayBuffer>; name: string } | null>>();
  const fetchAttachment = (url: string) => {
    let p = downloaded.get(url);
    if (!p) {
      p = fetch(url, { credentials: "same-origin" })
        .then(async (res) => {
          if (!res.ok) return null;
          const data = new Uint8Array(await res.arrayBuffer());
          return { data, name: dispositionName(res.headers.get("Content-Disposition")) };
        })
        .catch(() => null);
      downloaded.set(url, p);
    }
    return p;
  };

  /** 페이지 하나를 .md 로 쓰고 첨부를 옆 폴더에 넣는다. used 는 그 폴더 안에서 이미 쓴 이름 */
  const writePage = async (page: ExportPage, dir: string, mdName: string, used: Set<string>) => {
    let blocks = parseBlocks(page.content);
    const found = uploadedAttachments(blocks);
    if (found.size > 0) {
      const filesDir = uniqueName(used, `${mdName}_files`);
      const inFolder = new Set<string>();
      const map = new Map<string, string>();
      for (const [url, att] of found) {
        const got = await fetchAttachment(url);
        if (!got) {
          failed++;
          continue;
        }
        const id = url.slice(FILE_URL_PREFIX.length);
        const fileName = uniqueName(inFolder, safeAttachmentName(att.name || got.name, id));
        entries.push({ path: `${dir}${filesDir}/${fileName}`, data: got.data });
        map.set(url, `${encodeURIComponent(filesDir)}/${encodeURIComponent(fileName)}`);
        if (att.isImage) images++;
        else files++;
      }
      // 변환기가 첨부를 실제로 불러오지 않도록 변환 중에는 1px data: 자리표시자를 쓰고, 결과 문자열에서 바꾼다
      const placeholders = new Map<string, string>();
      for (const [url, rel] of map) {
        const token = `${BLANK_GIF}#rotion-export-${placeholders.size}`;
        placeholders.set(token, rel);
        map.set(url, token);
      }
      blocks = rewriteAttachmentUrls(blocks, map);
      let markdown = documentToMarkdown(page.title, JSON.stringify(blocks));
      for (const [token, rel] of placeholders) markdown = markdown.split(token).join(rel);
      entries.push({ path: `${dir}${mdName}.md`, data: encoder.encode(markdown) });
      return;
    }
    entries.push({
      path: `${dir}${mdName}.md`,
      data: encoder.encode(documentToMarkdown(page.title, JSON.stringify(blocks))),
    });
  };

  const walk = async (page: ExportPage, dir: string, used: Set<string>, forceFolder: boolean) => {
    const name = uniqueName(used, safeFileName(page.title));
    if (page.children.length === 0 && !forceFolder) {
      await writePage(page, dir, name, used);
      return;
    }
    const folder = `${dir}${name}/`;
    // 폴더 안에서는 자기 .md 이름을 먼저 차지해 하위 페이지와 겹치지 않게 한다
    const inner = new Set<string>([name.toLowerCase()]);
    await writePage(page, folder, name, inner);
    for (const child of page.children) await walk(child, folder, inner, false);
  };

  await walk(root, "", new Set(), true);
  return { blob: createZip(entries), images, files, failed };
}
