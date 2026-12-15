import { createDocument, updateDocument, uploadFile } from "../api/documents";
import { markdownToDocument } from "./markdown";
import { readZip, type UnzippedEntry } from "./unzip";

/**
 * ZIP 가져오기. Rotion/Notion 식 내보내기 구조를 페이지 트리로 되살린다.
 *  - "이름/이름.md" 또는 "이름.md" + "이름/" → 하위 페이지가 있는 페이지
 *  - .md 가 없는 폴더(안에 .md 가 있는 경우) → 빈 페이지 + 하위 페이지
 *  - "이름_files/" 등 .md 가 없는 폴더의 파일은 페이지가 아니라 첨부. 본문 링크(상대 경로)가 가리키면 업로드한다.
 * 페이지 순서는 ZIP 안의 순서를 따른다.
 */

const MAX_MD_BYTES = 2 * 1024 * 1024;
const IGNORED = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i;

export interface ZipImportResult {
  /** 맨 위 페이지 id (첫 번째) */
  firstId: string;
  pages: number;
  attachments: number;
  failed: string[];
}

interface PageNode {
  title: string;
  /** .md 경로. 없으면 폴더 이름으로 만든 빈 페이지 */
  mdPath: string;
  children: PageNode[];
}

const isMd = (p: string) => /\.(md|markdown)$/i.test(p);
const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const stripMd = (n: string) => n.replace(/\.(md|markdown)$/i, "");

/** 경로 정규화 ("a/./b/../c" → "a/c"). 루트 밖으로 나가면 null */
function normalize(path: string): string | null {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join("/");
}

/** ZIP 항목 목록을 페이지 트리로 만든다 */
function buildTree(paths: string[]): PageNode[] {
  // 폴더별 직속 항목(파일/하위 폴더)을 처음 나온 순서대로 모은다
  const items = new Map<string, { name: string; isDir: boolean }[]>();
  const hasMd = new Set<string>(); // 안쪽 어디엔가 .md 가 있는 폴더
  const add = (dir: string, name: string, isDir: boolean) => {
    const list = items.get(dir) ?? [];
    if (!list.some((i) => i.name === name && i.isDir === isDir)) list.push({ name, isDir });
    items.set(dir, list);
  };
  for (const path of paths) {
    const parts = path.split("/");
    for (let i = 0; i < parts.length; i++) {
      const dir = parts.slice(0, i).join("/");
      add(dir, parts[i], i < parts.length - 1);
      if (isMd(path) && i < parts.length - 1) hasMd.add(parts.slice(0, i + 1).join("/"));
    }
  }
  const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);

  const build = (dir: string, skipMd?: string): PageNode[] => {
    const list = items.get(dir) ?? [];
    const mdNames = new Set(list.filter((i) => !i.isDir && isMd(i.name)).map((i) => stripMd(i.name).toLowerCase()));
    const nodes: PageNode[] = [];
    for (const item of list) {
      const full = join(dir, item.name);
      if (!item.isDir) {
        if (!isMd(item.name) || item.name === skipMd) continue;
        // "이름.md" 옆에 "이름/" 폴더가 있으면 그 폴더가 하위 페이지 (Notion 형식)
        const sub = join(dir, stripMd(item.name));
        const subHasPages = list.some((i) => i.isDir && i.name === stripMd(item.name)) && hasMd.has(sub);
        nodes.push({ title: stripMd(item.name), mdPath: full, children: subHasPages ? build(sub) : [] });
        continue;
      }
      if (!hasMd.has(full)) continue; // .md 가 없는 폴더 = 첨부 폴더
      if (mdNames.has(item.name.toLowerCase())) continue; // 위의 "이름.md" + "이름/" 에서 처리
      // "이름/이름.md" 가 있으면 그 페이지가 폴더의 주인, 없으면 폴더 이름으로 빈 페이지
      const inner = items.get(full) ?? [];
      const own = inner.find((i) => !i.isDir && isMd(i.name) && stripMd(i.name) === item.name);
      nodes.push({
        title: item.name,
        mdPath: own ? join(full, own.name) : "",
        children: build(full, own?.name),
      });
    }
    return nodes;
  };
  return build("");
}

/* ---------- 본문 안의 상대 경로 첨부 ---------- */

type Inline = { type?: string; text?: string; href?: string; content?: Inline[] | string; styles?: unknown };
type Block = { type?: string; props?: Record<string, unknown>; content?: unknown; children?: Block[] };

const MEDIA_BLOCKS = new Set(["image", "video", "audio", "file"]);
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)$/i;
const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac)$/i;

const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
  bmp: "image/bmp", avif: "image/avif", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/mp4",
  ogv: "video/ogg", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", m4a: "audio/mp4",
  aac: "audio/aac", flac: "audio/flac", pdf: "application/pdf", txt: "text/plain", csv: "text/csv",
};

function blockTypeFor(name: string): "image" | "video" | "audio" | "file" {
  if (IMAGE_EXT.test(name)) return "image";
  if (VIDEO_EXT.test(name)) return "video";
  if (AUDIO_EXT.test(name)) return "audio";
  return "file";
}

/** 외부/절대 주소가 아닌 상대 경로인지 */
const isRelative = (url: string) => url !== "" && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(url);

function inlineText(content: Inline[] | string | undefined): string {
  if (typeof content === "string") return content;
  return (content ?? []).map((c) => (c.type === "link" ? inlineText(c.content) : (c.text ?? ""))).join("");
}

/**
 * 블록의 상대 경로 첨부를 업로드한 주소로 바꾼다.
 *  - 이미지/영상/오디오/파일 블록: 파일 확장자에 맞는 블록 종류로 바꾼다 (![](a.mp4) → 영상)
 *  - 링크 하나만 있는 문단: 파일 블록으로 바꾼다 (내보내기의 [이름](파일) 형식)
 *  - 그 밖의 문장 속 링크: 주소만 바꾼다
 */
async function rewriteBlocks(blocks: Block[], resolve: (url: string) => Promise<string | null>): Promise<Block[]> {
  const out: Block[] = [];
  for (const b of blocks) {
    let next: Block = { ...b };
    const url = b.props?.url;
    if (MEDIA_BLOCKS.has(b.type ?? "") && typeof url === "string" && isRelative(url)) {
      const uploaded = await resolve(url);
      if (uploaded) {
        const name = baseName(decodeSafe(url));
        next = { ...b, type: blockTypeFor(name), props: { ...b.props, url: uploaded, name: b.props?.name || name } };
      }
    } else if (b.type === "paragraph" && Array.isArray(b.content)) {
      const content = b.content as Inline[];
      const meaningful = content.filter((c) => !(c.type === "text" && !(c.text ?? "").trim()));
      const only = meaningful.length === 1 && meaningful[0].type === "link" ? meaningful[0] : null;
      if (only && only.href && isRelative(only.href)) {
        const uploaded = await resolve(only.href);
        if (uploaded) {
          const name = inlineText(only.content).trim() || baseName(decodeSafe(only.href));
          const type = blockTypeFor(baseName(decodeSafe(only.href)));
          next = { type, props: { url: uploaded, name }, children: b.children };
        }
      } else {
        const rewritten: Inline[] = [];
        for (const c of content) {
          if (c.type === "link" && c.href && isRelative(c.href)) {
            const uploaded = await resolve(c.href);
            rewritten.push(uploaded ? { ...c, href: uploaded } : c);
          } else rewritten.push(c);
        }
        next = { ...b, content: rewritten };
      }
    }
    if (b.children?.length) next.children = await rewriteBlocks(b.children, resolve);
    out.push(next);
  }
  return out;
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** ZIP 하나를 workspaceId 최상위로 가져온다 */
export async function importZip(workspaceId: string, file: File): Promise<ZipImportResult> {
  const entries = (await readZip(file)).filter((e) => !IGNORED.test(e.path));
  const byPath = new Map<string, UnzippedEntry>();
  for (const e of entries) {
    const n = normalize(e.path);
    if (n) byPath.set(n, e);
  }
  const tree = buildTree([...byPath.keys()]);
  const result: ZipImportResult = { firstId: "", pages: 0, attachments: 0, failed: [] };
  if (tree.length === 0) {
    result.failed.push(`${file.name} (Markdown 파일이 없습니다)`);
    return result;
  }

  const create = async (node: PageNode, parentId: string) => {
    let title = node.title;
    let blocks: Block[] = [];
    if (node.mdPath) {
      const entry = byPath.get(node.mdPath);
      if (entry && entry.size > MAX_MD_BYTES) {
        result.failed.push(`${node.mdPath} (2MB 초과)`);
      } else if (entry) {
        const parsed = markdownToDocument(new TextDecoder().decode(await entry.read()), baseName(node.mdPath));
        title = parsed.title;
        blocks = parsed.blocks as Block[];
      }
    }

    const doc = await createDocument(workspaceId, parentId, title);
    result.pages++;
    if (!result.firstId) result.firstId = doc.id;

    if (blocks.length > 0) {
      // 같은 파일은 이 페이지에 한 번만 올린다
      const dir = node.mdPath.includes("/") ? node.mdPath.slice(0, node.mdPath.lastIndexOf("/")) : "";
      const uploaded = new Map<string, Promise<string | null>>();
      const resolve = (url: string) => {
        const path = normalize(`${dir}/${decodeSafe(url.split(/[?#]/)[0])}`);
        const entry = path ? byPath.get(path) : undefined;
        if (!path || !entry || isMd(path)) return Promise.resolve(null);
        let p = uploaded.get(path);
        if (!p) {
          p = entry
            .read()
            .then((data) => {
              const name = baseName(path);
              const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
              return uploadFile(doc.id, new File([data], name, { type: MIME[ext] ?? "application/octet-stream" }));
            })
            .then((up) => {
              result.attachments++;
              return up.url;
            })
            .catch(() => {
              result.failed.push(path);
              return null;
            });
          uploaded.set(path, p);
        }
        return p;
      };
      const content = await rewriteBlocks(blocks, resolve);
      await updateDocument(doc.id, { content: JSON.stringify(content), baseVersion: doc.version });
    }

    for (const child of node.children) await create(child, doc.id);
  };

  for (const node of tree) await create(node, "");
  return result;
}
