import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./StatusChip.module.css";

type Tone = "muted" | "primary" | "warning" | "success" | "danger";

/** 단계 값과 색상 (색은 tokens.css 의 의미색을 쓴다). 목록에서는 group 순서대로 묶어 보여준다. */
export const STATUS_GROUPS: { label: string; tone: Tone; values: string[] }[] = [
  { label: "진행", tone: "primary", values: ["기획", "설계", "개발", "진행 중", "싱크", "팔로업"] },
  { label: "확인", tone: "warning", values: ["리뷰", "테스트", "QA", "확인 필요"] },
  { label: "완료", tone: "success", values: ["완료", "배포"] },
  { label: "문제", tone: "danger", values: ["디버깅", "픽스", "핫픽스", "이슈", "블로커"] },
  { label: "대기·중단", tone: "muted", values: ["대기", "보류", "취소", "드랍"] },
];

export const DEFAULT_STATUS = "대기";

function toneOf(value: string): Tone {
  return STATUS_GROUPS.find((g) => g.values.includes(value))?.tone ?? "muted";
}

interface StatusChipProps {
  value: string;
  editable: boolean;
  onChange: (value: string) => void;
}

/**
 * 단계 칩. 편집 가능할 때 누르면 단계 목록이 열린다.
 * 표 셀은 가로 스크롤 영역이라 잘리지 않도록 목록은 body 에 띄운다.
 */
export function StatusChip({ value, editable, onChange }: StatusChipProps) {
  const chipRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  // 칩 아래(공간이 부족하면 위)에 붙이고, 오른쪽이 넘치면 왼쪽으로 당긴다
  const place = useCallback(() => {
    if (!chipRef.current) return;
    const r = chipRef.current.getBoundingClientRect();
    const menuH = menuRef.current?.offsetHeight ?? 0;
    const menuW = menuRef.current?.offsetWidth ?? 0;
    const top = r.bottom + 4 + menuH > window.innerHeight ? Math.max(8, r.top - 4 - menuH) : r.bottom + 4;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - menuW - 8));
    setPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !chipRef.current?.contains(t)) setOpen(false);
    };
    // 페이지가 스크롤되면 칩을 따라가고, 목록 자체의 스크롤은 무시한다
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      place();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  const select = (v: string) => {
    setOpen(false);
    chipRef.current?.focus();
    if (v !== value) onChange(v);
  };

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      chipRef.current?.focus();
    } else if (["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(e.key)) {
      e.preventDefault();
      const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
      const next = (i + step + items.length) % items.length;
      items[next]?.focus();
    }
  };

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        contentEditable={false}
        className={`${styles.chip} ${styles[toneOf(value)]}`}
        disabled={!editable}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`단계: ${value}`}
        onMouseDown={(e) => e.preventDefault()} // 에디터 선택이 칩으로 옮겨가지 않게 한다
        onClick={() => editable && setOpen((v) => !v)}
      >
        {value}
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className={styles.menu}
            style={{ top: pos.top, left: pos.left }}
            onKeyDown={onMenuKeyDown}
          >
            {STATUS_GROUPS.map((g) => (
              <div key={g.label} role="group" aria-label={g.label}>
                <div className={styles.groupLabel}>{g.label}</div>
                <div className={styles.groupItems}>
                  {g.values.map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="menuitemradio"
                      aria-checked={v === value}
                      className={styles.option}
                      onClick={() => select(v)}
                    >
                      <span className={`${styles.chip} ${styles[g.tone]}`}>{v}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
