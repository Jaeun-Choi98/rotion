import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import styles from "./EmbedBlock.module.css";

export const EMBED_DEFAULT_HEIGHT = 480;
const MIN_HEIGHT = 160;

/**
 * 임베드할 주소를 확인한다. 스킴이 없으면 https 로 본다.
 * Rotion 자신의 주소는 막는다: 같은 출처 페이지를 스크립트 허용 상태로 띄우면 부모 페이지(로그인 세션)에 접근할 수 있다.
 */
export function parseEmbedUrl(raw: string): { url: string } | { error: string } {
  const text = raw.trim();
  if (!text) return { error: "주소를 입력하세요." };
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return { error: "올바른 주소가 아닙니다." };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { error: "http 또는 https 주소만 넣을 수 있습니다." };
  if (u.origin === window.location.origin) return { error: "Rotion 페이지는 임베드할 수 없습니다. 링크로 넣어 주세요." };
  return { url: u.href };
}

interface EmbedViewProps {
  url: string;
  height: number;
  editable: boolean;
  onChange: (props: { url?: string; height?: number }) => void;
}

/** 다른 웹 페이지를 현재 페이지 안에 iframe 으로 보여주는 블록 */
export function EmbedView({ url, height, editable, onChange }: EmbedViewProps) {
  const [editing, setEditing] = useState(!url);

  if (!url || editing) {
    if (!editable) return null;
    return (
      <EmbedForm
        initial={url}
        onSubmit={(next) => {
          setEditing(false);
          onChange({ url: next });
        }}
        onCancel={url ? () => setEditing(false) : undefined}
      />
    );
  }
  return <EmbedFrame url={url} height={height} editable={editable} onHeight={(h) => onChange({ height: h })} onEdit={() => setEditing(true)} />;
}

function EmbedForm({ initial, onSubmit, onCancel }: { initial: string; onSubmit: (url: string) => void; onCancel?: () => void }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const inputId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = parseEmbedUrl(value);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    onSubmit(result.url);
  };

  return (
    <form className={styles.form} contentEditable={false} onSubmit={submit}>
      <label className={styles.label} htmlFor={inputId}>
        웹 페이지 임베드
      </label>
      <div className={styles.row}>
        <input
          className={styles.input}
          id={inputId}
          type="text"
          inputMode="url"
          placeholder="https://"
          value={value}
          autoFocus
          aria-invalid={!!error}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            // 입력 중 키가 에디터 단축키로 처리되지 않게 한다
            e.stopPropagation();
            if (e.key === "Escape" && onCancel) onCancel();
          }}
          onPaste={(e) => e.stopPropagation()}
        />
        <button type="submit" className={styles.primary}>
          임베드
        </button>
        {onCancel && (
          <button type="button" className={styles.secondary} onClick={onCancel}>
            취소
          </button>
        )}
      </div>
      {error ? (
        <div className={styles.error} role="alert">
          {error}
        </div>
      ) : (
        <div className={styles.hint}>
          링크로 이동하지 않고 이 페이지 안에서 볼 수 있습니다. 사이트가 임베드를 막아 두면 표시되지 않습니다.
        </div>
      )}
    </form>
  );
}

interface EmbedFrameProps {
  url: string;
  height: number;
  editable: boolean;
  onHeight: (height: number) => void;
  onEdit: () => void;
}

function EmbedFrame({ url, height, editable, onHeight, onEdit }: EmbedFrameProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  })();

  // 편집 가능할 때 아래쪽 모서리로 높이를 조절하면 저장한다
  useEffect(() => {
    const box = boxRef.current;
    if (!editable || !box) return;
    let timer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const h = Math.round(box.getBoundingClientRect().height);
        if (Math.abs(h - height) > 4) onHeight(h);
      }, 400);
    });
    ro.observe(box);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [editable, height, onHeight]);

  return (
    <div className={styles.block} contentEditable={false}>
      <div
        ref={boxRef}
        className={`${styles.frameBox} ${editable ? styles.resizable : ""}`}
        style={{ height: Math.max(MIN_HEIGHT, height) }}
      >
        <iframe
          className={styles.frame}
          src={url}
          title={`임베드된 웹 페이지: ${host}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
        />
      </div>
      <div className={styles.caption}>
        <span className="truncate" title={url}>
          {host}
        </span>
        <a className={styles.link} href={url} target="_blank" rel="noopener noreferrer">
          새 창에서 열기
        </a>
        {editable && (
          <button type="button" className={styles.link} onClick={onEdit}>
            주소 변경
          </button>
        )}
      </div>
    </div>
  );
}
