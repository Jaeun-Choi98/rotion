import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./StatusChip.module.css";

/** 단계 값과 색상 (색은 tokens.css 의 의미색을 쓴다) */
export const STATUS_OPTIONS = [
  { value: "대기", tone: "muted" },
  { value: "개발", tone: "primary" },
  { value: "테스트", tone: "warning" },
  { value: "완료", tone: "success" },
  { value: "디버깅", tone: "danger" },
] as const;

export const DEFAULT_STATUS = STATUS_OPTIONS[0].value;

function toneOf(value: string): string {
  return STATUS_OPTIONS.find((o) => o.value === value)?.tone ?? "muted";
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

  useLayoutEffect(() => {
    if (!open || !chipRef.current) return;
    const r = chipRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: r.left });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !chipRef.current?.contains(t)) setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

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
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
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
            {STATUS_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="menuitemradio"
                aria-checked={o.value === value}
                className={styles.option}
                onClick={() => select(o.value)}
              >
                <span className={`${styles.chip} ${styles[o.tone]}`}>{o.value}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
