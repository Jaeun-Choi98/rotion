// 백엔드 response.BaseResponse 형식
export interface BaseResponse<T> {
  result: number;
  data: T;
}

export const RESULT = {
  SUCCESS: 0,
  FAIL: 1,
  INVALID_DATA: 5,
  INVALID_TOKEN: 6,
  FORBIDDEN: 7,
  NOT_FOUND: 10,
  ARCHIVED_DOCUMENT: 11,
  VERSION_CONFLICT: 12,
  FILE_TOO_LARGE: 13,
  INVALID_LOGIN: 100,
  DUPLICATE_USER: 102,
  DUPLICATE_TEAM: 103,
  TOO_MANY_LOGIN: 104,
} as const;

const MESSAGES: Record<number, string> = {
  [RESULT.INVALID_DATA]: "입력값이 올바르지 않습니다.",
  [RESULT.INVALID_TOKEN]: "로그인이 필요합니다.",
  [RESULT.FORBIDDEN]: "권한이 없습니다.",
  [RESULT.NOT_FOUND]: "대상을 찾을 수 없습니다.",
  [RESULT.ARCHIVED_DOCUMENT]: "휴지통에 있는 문서는 수정할 수 없습니다.",
  [RESULT.VERSION_CONFLICT]: "다른 사용자가 먼저 수정했습니다.",
  [RESULT.FILE_TOO_LARGE]: "파일이 너무 큽니다.",
  [RESULT.INVALID_LOGIN]: "ID 또는 비밀번호가 올바르지 않습니다.",
  [RESULT.DUPLICATE_USER]: "이미 사용 중인 ID입니다.",
  [RESULT.DUPLICATE_TEAM]: "이미 사용 중인 팀 이름입니다.",
  [RESULT.TOO_MANY_LOGIN]: "로그인에 여러 번 실패했습니다. 1분 후 다시 시도해 주세요.",
};

export class ApiError extends Error {
  status: number;
  result: number | null;

  constructor(status: number, result: number | null, message: string) {
    super(message);
    this.status = status;
    this.result = result;
  }
}

let unauthorizedHandler: (() => void) | null = null;

/** 401 응답 시 호출할 처리 (AuthProvider 가 등록: 사용자 정보 초기화 후 로그인 화면 이동) */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** FormData 면 multipart 로 그대로 보내고, 그 외는 JSON 으로 보낸다 */
  body?: unknown;
  signal?: AbortSignal;
  /** true 면 401 이어도 로그인 화면으로 이동하지 않는다 (로그인/세션 확인/공개 문서 요청) */
  skipAuthRedirect?: boolean;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, signal, skipAuthRedirect = false } = options;

  let res: Response;
  try {
    res = await fetch(path, {
      method,
      signal,
      credentials: "same-origin",
      headers: body !== undefined && !(body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, null, "서버에 연결할 수 없습니다.");
  }

  let payload: BaseResponse<T> | null = null;
  try {
    payload = (await res.json()) as BaseResponse<T> | null;
  } catch {
    payload = null;
  }

  if (res.status === 401 && !skipAuthRedirect) {
    unauthorizedHandler?.();
  }

  const result = payload && typeof payload.result === "number" ? payload.result : null;
  if (!res.ok || result !== RESULT.SUCCESS) {
    const message = (result !== null && MESSAGES[result]) || "요청을 처리하지 못했습니다.";
    throw new ApiError(res.status, result, message);
  }
  return (payload as BaseResponse<T>).data;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return "알 수 없는 오류가 발생했습니다.";
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}
