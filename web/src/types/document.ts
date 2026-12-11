// 백엔드 response.UserResponse / DocumentResponse / DocumentDetailResponse 와 필드명을 맞춘다.
export interface User {
  id: string;
  username: string;
  name: string;
}

export interface DocumentMeta {
  id: string;
  title: string;
  parentId: string; // "" 이면 최상위
  isArchived: boolean;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetail extends DocumentMeta {
  content: string; // BlockNote 블록 배열 JSON 문자열, 비어 있으면 ""
}
