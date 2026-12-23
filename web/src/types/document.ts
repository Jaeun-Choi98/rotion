// 백엔드 response 패키지(UserResponse, WorkspaceResponse, DocumentResponse, TeamResponse)와 필드명을 맞춘다.
// 원래 로그인 ID 는 서버에 해시로만 저장되므로 화면에 표시할 수 없다.
export interface User {
  id: string;
  name: string;
  role: "admin" | "user";
}

export interface Workspace {
  id: string; // "user:{userId}" | "team:{teamId}"
  type: "personal" | "team";
  name: string;
}

/** 본문 폭. "" 은 기본 폭 */
export type PageWidth = "" | "narrow" | "wide" | "full";

export interface DocumentMeta {
  id: string;
  workspaceId: string;
  title: string;
  parentId: string; // "" 이면 최상위
  isArchived: boolean;
  isPublished: boolean;
  width: PageWidth;
  version: number; // 제목/본문 수정마다 증가 (충돌 감지)
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetail extends DocumentMeta {
  content: string; // BlockNote 블록 배열 JSON 문자열, 비어 있으면 ""
}

export interface Team {
  id: string;
  name: string;
  memberIds: string[];
  createdAt: string;
}

// 관리자 사용자 목록 (response.AdminUserResponse). 사용자 관리 API 는 idHash 로, 팀 구성원은 id 로 지정한다.
export interface AdminUser {
  idHash: string;
  id: string;
  name: string;
  createdAt: string;
}

// 미사용 첨부 파일 (response.UnusedUploadReportResponse)
export interface UnusedUpload {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
  documentId: string;
  documentTitle: string;
  documentExists: boolean;
  workspaceName: string;
}

export interface UnusedUploadReport {
  graceHours: number;
  totalCount: number;
  totalSize: number;
  items: UnusedUpload[];
}
