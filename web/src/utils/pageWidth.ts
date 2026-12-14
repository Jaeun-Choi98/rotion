import type { PageWidth } from "../types/document";

/** 페이지 메뉴에 보여줄 폭 선택지 (좁은 순) */
export const PAGE_WIDTH_OPTIONS: { value: PageWidth; label: string }[] = [
  { value: "narrow", label: "좁게" },
  { value: "", label: "기본" },
  { value: "wide", label: "넓게" },
  { value: "full", label: "전체" },
];

/** 폭 값에 맞는 CSS Modules 클래스 이름 (DocumentPage.module.css) */
export function pageWidthClass(styles: Record<string, string>, width: PageWidth | undefined): string {
  switch (width) {
    case "narrow":
      return styles.widthNarrow;
    case "wide":
      return styles.widthWide;
    case "full":
      return styles.widthFull;
    default:
      return "";
  }
}
