import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./Modal.module.css";

interface ModalProps {
  onClose: () => void;
  labelledBy?: string;
  label?: string;
  children: ReactNode;
}

/** Esc 또는 바깥 클릭으로 닫히는 모달. 닫히면 이전 포커스로 돌아간다. */
export function Modal({ onClose, labelledBy, label, children }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className={styles.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={label}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

/** 되돌릴 수 없는 동작 확인용. 처리 중 버튼 비활성화, 실패 시 메시지 표시 */
export function ConfirmModal({ title, message, confirmLabel, danger, onConfirm, onClose }: ConfirmModalProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmRef.current?.focus();
  }, []);

  const handleConfirm = async () => {
    setPending(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "요청을 처리하지 못했습니다.");
      setPending(false);
    }
  };

  return (
    <Modal onClose={onClose} labelledBy="confirm-title">
      <div className={styles.confirmBody}>
        <h2 id="confirm-title" className={styles.confirmTitle}>
          {title}
        </h2>
        <p className={styles.confirmMessage}>{message}</p>
        {error && (
          <p className={styles.confirmError} role="alert">
            {error}
          </p>
        )}
        <div className={styles.confirmActions}>
          <button type="button" className="btn" onClick={onClose} disabled={pending}>
            취소
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={danger ? "btn btn-danger" : "btn btn-primary"}
            onClick={handleConfirm}
            disabled={pending}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
