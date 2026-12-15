/**
 * ZIP 파일 읽기 (가져오기용). 라이브러리 없이 중앙 디렉터리를 읽고,
 * 압축 방식은 저장(0)과 deflate(8)를 지원한다. deflate 는 브라우저 DecompressionStream 으로 푼다.
 * 파일 이름은 UTF-8 플래그가 없으면 UTF-8 → EUC-KR(윈도우 한글) 순으로 해석한다.
 */

export interface UnzippedEntry {
  /** 폴더 구분 "/" */
  path: string;
  size: number;
  /** 필요할 때 내용을 푼다 */
  read: () => Promise<Uint8Array<ArrayBuffer>>;
}

export class ZipError extends Error {}

function decodeName(bytes: Uint8Array, utf8Flag: boolean): string {
  if (utf8Flag) return new TextDecoder("utf-8").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder("euc-kr").decode(bytes);
    } catch {
      return new TextDecoder("utf-8").decode(bytes);
    }
  }
}

async function inflateRaw(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === "undefined") {
    throw new ZipError("이 브라우저는 압축 해제를 지원하지 않습니다.");
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZip(file: Blob): Promise<UnzippedEntry[]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(buf.buffer);

  // 중앙 디렉터리 끝(EOCD)은 파일 끝에서 22 + 주석(최대 65535) 바이트 안에 있다
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError("ZIP 파일 형식이 아닙니다.");

  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  if (count === 0xffff || p === 0xffffffff) throw new ZipError("너무 큰 ZIP(ZIP64)은 지원하지 않습니다.");

  const entries: UnzippedEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || view.getUint32(p, true) !== 0x02014b50) throw new ZipError("ZIP 파일이 손상되었습니다.");
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const path = decodeName(buf.subarray(p + 46, p + 46 + nameLen), (flags & 0x0800) !== 0).replace(/\\/g, "/");
    p += 46 + nameLen + extraLen + commentLen;

    if (path.endsWith("/")) continue; // 폴더
    if (flags & 0x0001) throw new ZipError("암호가 걸린 ZIP 은 가져올 수 없습니다.");

    entries.push({
      path,
      size,
      read: async () => {
        if (view.getUint32(localOffset, true) !== 0x04034b50) throw new ZipError(`손상된 항목: ${path}`);
        const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
        const raw = buf.slice(start, start + compSize);
        if (method === 0) return raw;
        if (method === 8) return inflateRaw(raw);
        throw new ZipError(`지원하지 않는 압축 방식입니다: ${path}`);
      },
    });
  }
  return entries;
}
