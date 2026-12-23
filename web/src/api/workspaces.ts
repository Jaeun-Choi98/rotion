import type { AdminUser, Team, UnusedUploadReport, Workspace } from "../types/document";
import { request } from "./client";

export function listWorkspaces(signal?: AbortSignal) {
  return request<Workspace[]>("/api/workspaces", { signal });
}

// 관리자 전용
export function listUsers(signal?: AbortSignal) {
  return request<AdminUser[]>("/api/users", { signal });
}

export function addUser(name: string, id: string, password: string) {
  return request<AdminUser>("/api/users", { method: "POST", body: { name, id, password } });
}

export function deleteUser(idHash: string) {
  return request<null>(`/api/users/${encodeURIComponent(idHash)}`, { method: "DELETE" });
}

export function resetPassword(idHash: string, password: string) {
  return request<null>(`/api/users/${encodeURIComponent(idHash)}/password`, { method: "PUT", body: { password } });
}

export function listTeams(signal?: AbortSignal) {
  return request<Team[]>("/api/admin/teams", { signal });
}

export function createTeam(name: string, memberIds: string[]) {
  return request<Team>("/api/admin/teams", { method: "POST", body: { name, memberIds } });
}

export function updateTeam(id: string, body: { name?: string; memberIds?: string[] }) {
  return request<Team>(`/api/admin/teams/${encodeURIComponent(id)}`, { method: "PATCH", body });
}

export function deleteTeam(id: string) {
  return request<null>(`/api/admin/teams/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function listUnusedUploads(signal?: AbortSignal) {
  return request<UnusedUploadReport>("/api/admin/uploads/unused", { signal });
}

export function cleanupUploads(ids: string[]) {
  return request<{ deletedCount: number; deletedSize: number }>("/api/admin/uploads/cleanup", {
    method: "POST",
    body: { ids },
  });
}
