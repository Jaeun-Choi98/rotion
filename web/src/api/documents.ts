import type { DocumentDetail, DocumentMeta } from "../types/document";
import { request } from "./client";

export function listChildren(parentId: string, signal?: AbortSignal) {
  return request<DocumentMeta[]>(`/api/documents?parentId=${encodeURIComponent(parentId)}`, { signal });
}

export function searchDocuments(query: string, signal?: AbortSignal) {
  return request<DocumentMeta[]>(`/api/documents/search?q=${encodeURIComponent(query)}`, { signal });
}

export function listTrash(signal?: AbortSignal) {
  return request<DocumentMeta[]>("/api/documents/trash", { signal });
}

export function createDocument(parentId = "", title = "") {
  return request<DocumentMeta>("/api/documents", { method: "POST", body: { title, parentId } });
}

export function getDocument(id: string, signal?: AbortSignal) {
  return request<DocumentDetail>(`/api/documents/${encodeURIComponent(id)}`, { signal });
}

export interface UpdateDocumentBody {
  title?: string;
  content?: string;
  isPublished?: boolean;
}

export function updateDocument(id: string, body: UpdateDocumentBody) {
  return request<DocumentMeta>(`/api/documents/${encodeURIComponent(id)}`, { method: "PATCH", body });
}

export function archiveDocument(id: string) {
  return request<null>(`/api/documents/${encodeURIComponent(id)}/archive`, { method: "POST" });
}

export function restoreDocument(id: string) {
  return request<null>(`/api/documents/${encodeURIComponent(id)}/restore`, { method: "POST" });
}

export function removeDocument(id: string) {
  return request<null>(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function getPublishedDocument(id: string, signal?: AbortSignal) {
  return request<DocumentDetail>(`/api/public/documents/${encodeURIComponent(id)}`, {
    signal,
    skipAuthRedirect: true,
  });
}
