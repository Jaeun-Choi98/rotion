import { useEffect, useRef, type ReactNode } from "react";
import styles from "./Popover.module.css";

type Placement = "bottomStart" | "bottomEnd" | "rightEnd";

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  trigger: ReactNode;
  placement?: Placement;
  className?: string;
  children: ReactNode;
}

/** 트리거 기준으로 열리는 패널. 바깥 클릭과 Esc 로 닫힌다. */
export function Popover({ open, onClose, trigger, placement = "bottomStart", className, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      // 팝오버 안에서 연 모달(포털)은 바깥 클릭으로 보지 않는다
      if (target.closest?.('[role="dialog"]')) return;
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

  return (
    <div ref={ref} className={styles.anchor}>
      {trigger}
      {open && <div className={`${styles.panel} ${styles[placement]} ${className ?? ""}`}>{children}</div>}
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
