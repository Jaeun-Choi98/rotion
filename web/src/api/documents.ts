import type { DocumentDetail, DocumentMeta, PageWidth } from "../types/document";
import { request } from "./client";

const q = encodeURIComponent;

export function listChildren(workspaceId: string, parentId: string, signal?: AbortSignal) {
  return request<DocumentMeta[]>(`/api/documents?workspaceId=${q(workspaceId)}&parentId=${q(parentId)}`, { signal });
}

export function searchDocuments(workspaceId: string, query: string, signal?: AbortSignal) {
  return request<DocumentMeta[]>(`/api/documents/search?workspaceId=${q(workspaceId)}&q=${q(query)}`, { signal });
}

export function listTrash(workspaceId: string, signal?: AbortSignal) {
  return request<DocumentMeta[]>(`/api/documents/trash?workspaceId=${q(workspaceId)}`, { signal });
}

export function createDocument(workspaceId: string, parentId = "", title = "") {
  return request<DocumentMeta>("/api/documents", { method: "POST", body: { workspaceId, title, parentId } });
}

export function getDocument(id: string, signal?: AbortSignal) {
  return request<DocumentDetail>(`/api/documents/${q(id)}`, { signal });
}

export interface UpdateDocumentBody {
  title?: string;
  content?: string;
  isPublished?: boolean;
  width?: PageWidth;
  /** 제목/본문 수정 시 기준 버전. 생략하면 충돌 검사 없이 덮어쓴다. */
  baseVersion?: number;
}

export function updateDocument(id: string, body: UpdateDocumentBody) {
  return request<DocumentMeta>(`/api/documents/${q(id)}`, { method: "PATCH", body });
}

export function archiveDocument(id: string) {
  return request<null>(`/api/documents/${q(id)}/archive`, { method: "POST" });
}

export function restoreDocument(id: string) {
  return request<null>(`/api/documents/${q(id)}/restore`, { method: "POST" });
}

export function removeDocument(id: string) {
  return request<null>(`/api/documents/${q(id)}`, { method: "DELETE" });
}

export function getPublishedDocument(id: string, signal?: AbortSignal) {
  return request<DocumentDetail>(`/api/public/documents/${q(id)}`, {
    signal,
    skipAuthRedirect: true,
  });
}

// 백엔드 response.UploadResponse
export interface UploadedFile {
  id: string;
  url: string;
  name: string;
  mimeType: string;
  size: number;
}

export function uploadFile(documentId: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return request<UploadedFile>(`/api/documents/${q(documentId)}/files`, { method: "POST", body: form });
}

/** 문서와 하위 문서를 workspaceId 의 parentId 아래로 복사한다 (parentId 가 비면 최상위). 복사본 최상위 문서를 돌려준다. */
export function copyDocument(id: string, workspaceId: string, parentId = "") {
  return request<DocumentMeta>(`/api/documents/${q(id)}/copy`, { method: "POST", body: { workspaceId, parentId } });
}

/**
 * 문서(하위 문서 포함)를 같은 워크스페이스의 parentId 아래로 옮긴다 (parentId 가 비면 최상위).
 * beforeId/afterId 를 주면 그 형제 문서의 앞/뒤에 놓는다 (같은 부모 안 순서 바꾸기). 없으면 맨 끝.
 */
export function moveDocument(id: string, parentId: string, position: { beforeId?: string; afterId?: string } = {}) {
  return request<DocumentMeta>(`/api/documents/${q(id)}/move`, {
    method: "POST",
    body: { parentId, ...position },
  });
}
