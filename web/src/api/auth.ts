import type { User } from "../types/document";
import { request } from "./client";

export function login(username: string, password: string) {
  return request<User>("/api/auth/login", {
    method: "POST",
    body: { username, password },
    skipAuthRedirect: true,
  });
}

export function signup(username: string, name: string, password: string) {
  return request<User>("/api/auth/signup", {
    method: "POST",
    body: { username, name, password },
    skipAuthRedirect: true,
  });
}

export function logout() {
  return request<null>("/api/auth/logout", { method: "POST", skipAuthRedirect: true });
}

/** 로그인 상태가 아니면 null */
export function fetchMe() {
  return request<User | null>("/api/auth/me", { skipAuthRedirect: true });
}
