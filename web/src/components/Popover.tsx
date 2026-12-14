import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./Popover.module.css";

type Placement = "bottomStart" | "bottomEnd" | "rightEnd";

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  trigger: ReactNode;
  placement?: Placement;
  className?: string;
  /**
   * 패널을 body 에 띄운다. 스크롤 영역(사이드바 페이지 목록 등) 안에서 열면
   * 영역 밖으로 나가는 부분이 잘리므로 그런 곳에서 쓴다.
   */
  portal?: boolean;
  children: ReactNode;
}

/** 트리거 기준으로 열리는 패널. 바깥 클릭과 Esc 로 닫힌다. */
export function Popover({ open, onClose, trigger, placement = "bottomStart", className, portal, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  // portal 모드: 트리거 위치에 맞춰 놓고 화면 밖으로 나가지 않게 당긴다
  useLayoutEffect(() => {
    if (!open || !portal) return;
    const place = () => {
      const anchor = ref.current?.getBoundingClientRect();
      const panel = panelRef.current;
      if (!anchor || !panel) return;
      const w = panel.offsetWidth;
      const h = panel.offsetHeight;
      let top = placement === "rightEnd" ? anchor.bottom - h : anchor.bottom + 4;
      let left = placement === "bottomEnd" ? anchor.right - w : placement === "rightEnd" ? anchor.right + 4 : anchor.left;
      if (top + h > window.innerHeight - 8) top = Math.max(8, anchor.top - 4 - h);
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, portal, placement]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      // 팝오버 안에서 연 모달(포털)은 바깥 클릭으로 보지 않는다
      if (target.closest?.('[role="dialog"]')) return;
      if (panelRef.current?.contains(target)) return;
      if (ref.current && !ref.current.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (portal) {
    return (
      <div ref={ref} className={styles.anchor}>
        {trigger}
        {open &&
          createPortal(
            <div
              ref={panelRef}
              className={`${styles.panel} ${styles.fixed} ${className ?? ""}`}
              // 위치 계산 전 첫 그리기에서는 보이지 않게 둔다
              style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden", top: 0, left: 0 }}
            >
              {children}
            </div>,
            document.body,
          )}
      </div>
    );
  }

  return (
    <div ref={ref} className={styles.anchor}>
      {trigger}
      {open && (
        <div ref={panelRef} className={`${styles.panel} ${styles[placement]} ${className ?? ""}`}>
          {children}
        </div>
      )}
    </div>
  );
}

interface MenuItemProps {
  icon?: ReactNode;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function MenuItem({ icon, danger, onClick, children }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`${styles.item} ${danger ? styles.itemDanger : ""}`}
      onClick={onClick}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  );
}
