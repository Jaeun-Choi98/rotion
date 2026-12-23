import type { User } from "../types/document";
import { ApiError, request } from "./client";

export function login(id: string, password: string) {
  return request<User>("/api/auth/login", {
    method: "POST",
    body: { id, password },
    skipAuthRedirect: true,
  });
}

export function logout() {
  return request<null>("/api/auth/logout", { method: "POST", skipAuthRedirect: true });
}

/** 로그인 상태가 아니면(401) null */
export async function fetchMe() {
  try {
    return await request<User>("/api/auth/me", { skipAuthRedirect: true });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}
