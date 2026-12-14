import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { FitIcon, HandIcon, MinusIcon, MonitorIcon, PhoneIcon, PlusIcon } from "../icons";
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

export type EmbedDevice = "desktop" | "mobile";

interface EmbedViewProps {
  url: string;
  height: number;
  zoom: number;
  device: EmbedDevice;
  editable: boolean;
  onChange: (props: { url?: string; height?: number; zoom?: number; device?: EmbedDevice }) => void;
}

/** 다른 웹 페이지를 현재 페이지 안에 iframe 으로 보여주는 블록 */
export function EmbedView({ url, height, zoom, device, editable, onChange }: EmbedViewProps) {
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
  return (
    <EmbedFrame
      url={url}
      height={height}
      zoom={zoom}
      device={device}
      editable={editable}
      onChange={onChange}
      onEdit={() => setEditing(true)}
    />
  );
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
  zoom: number;
  device: EmbedDevice;
  editable: boolean;
  onChange: (props: { height?: number; zoom?: number; device?: EmbedDevice }) => void;
  onEdit: () => void;
}

/**
 * 사이트는 선택한 기기의 화면 폭으로 그린 뒤 배율을 적용한다.
 * 영역 폭을 그대로 쓰면 PC 화면이 모바일 화면으로 바뀌거나 잘린다.
 */
const DEVICE_WIDTH: Record<EmbedDevice, number> = { desktop: 1280, mobile: 390 };
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2];

function EmbedFrame({ url, height, zoom: savedZoom, device: savedDevice, editable, onChange, onEdit }: EmbedFrameProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // 0 이면 영역 폭에 맞춤. 읽기 전용이어도 보는 사람이 바꿔 볼 수 있다 (저장은 편집 가능할 때만).
  const [zoomSetting, setZoomSetting] = useState(savedZoom);
  const [device, setDevice] = useState<EmbedDevice>(savedDevice === "mobile" ? "mobile" : "desktop");
  const [panMode, setPanMode] = useState(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  useEffect(() => setZoomSetting(savedZoom), [savedZoom]);
  useEffect(() => setDevice(savedDevice === "mobile" ? "mobile" : "desktop"), [savedDevice]);
  const virtualWidth = DEVICE_WIDTH[device];

  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  })();

  // 영역 크기를 추적하고, 편집 가능할 때 아래쪽 모서리로 바꾼 높이를 저장한다
  const heightRef = useRef(height);
  heightRef.current = height;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let timer = 0;
    const ro = new ResizeObserver(() => {
      // 스크롤바가 생기고 사라져도 값이 바뀌지 않도록 테두리 안쪽의 바깥 크기를 쓴다.
      // (clientWidth 를 쓰면 맞춤 배율 → 스크롤바 → 폭 감소 → 배율 변경이 반복된다)
      const cs = getComputedStyle(el);
      const bx = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
      const by = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
      const next = { w: Math.floor(el.offsetWidth - bx), h: Math.floor(el.offsetHeight - by) };
      setBox((prev) => (prev.w === next.w && prev.h === next.h ? prev : next));
      if (!editable) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const h = Math.round(el.getBoundingClientRect().height);
        if (Math.abs(h - heightRef.current) > 4) onChangeRef.current({ height: h });
      }, 400);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [editable]);

  const fitZoom = box.w > 0 ? Math.min(1, box.w / virtualWidth) : 0.5;
  const zoom = zoomSetting > 0 ? zoomSetting : fitZoom;
  // 맞춤 배율일 때 영역을 꽉 채우는 가상 화면 높이. 확대하면 가로/세로로 넘쳐서 이동할 수 있다.
  const virtualHeight = Math.max(MIN_HEIGHT, box.h) / fitZoom;
  // 맞춤 이하 배율이면 영역 안에 다 들어가므로 스크롤바를 두지 않는다 (소수점 오차로 1px 넘쳐도 스크롤바가 생기지 않게)
  const fits = zoom <= fitZoom + 0.001;
  const stageWidth = Math.floor(virtualWidth * zoom);
  const stageHeight = Math.floor(virtualHeight * zoom);

  const applyZoom = (next: number) => {
    setZoomSetting(next);
    if (editable) onChange({ zoom: next });
  };
  // 기기를 바꾸면 배율은 맞춤으로 돌린다
  const applyDevice = (next: EmbedDevice) => {
    if (next === device) return;
    setDevice(next);
    setZoomSetting(0);
    if (editable) onChange({ device: next, zoom: 0 });
  };
  const zoomBy = (dir: 1 | -1) => {
    const steps = dir > 0 ? ZOOM_STEPS.filter((z) => z > zoom + 0.001) : ZOOM_STEPS.filter((z) => z < zoom - 0.001).reverse();
    if (steps.length > 0) applyZoom(steps[0]);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const el = boxRef.current;
    if (!el) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const el = boxRef.current;
    if (!el || !drag.current) return;
    el.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
    el.scrollTop = drag.current.top - (e.clientY - drag.current.y);
  };
  const endDrag = () => {
    drag.current = null;
  };

  return (
    <div className={styles.block} contentEditable={false}>
      <div className={styles.viewport}>
        <div
          ref={boxRef}
          className={`${styles.frameBox} ${editable ? styles.resizable : ""}`}
          style={{ height: Math.max(MIN_HEIGHT, height), overflow: fits ? "hidden" : "auto" }}
        >
          {/* 영역보다 좁으면(모바일, 축소) 가운데에 둔다 */}
          <div className={styles.stage} style={{ width: stageWidth, height: stageHeight, overflow: "hidden" }}>
            <iframe
              className={styles.frame}
              src={url}
              title={`임베드된 웹 페이지: ${host}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
              style={{ width: virtualWidth, height: virtualHeight, transform: `scale(${zoom})` }}
            />
          </div>
        </div>
        {panMode && (
          <div
            className={styles.panLayer}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onWheel={(e) => boxRef.current?.scrollBy(e.deltaX, e.deltaY)}
            aria-hidden="true"
          />
        )}
      </div>
      <div className={styles.caption}>
        <div className={styles.tools} role="toolbar" aria-label="임베드 보기 조절">
          <button
            type="button"
            className={styles.tool}
            onClick={() => applyDevice("desktop")}
            aria-pressed={device === "desktop"}
            aria-label="PC 화면으로 보기"
            title="PC 화면으로 보기 (1280px)"
          >
            <MonitorIcon size={14} />
          </button>
          <button
            type="button"
            className={styles.tool}
            onClick={() => applyDevice("mobile")}
            aria-pressed={device === "mobile"}
            aria-label="모바일 화면으로 보기"
            title="모바일 화면으로 보기 (390px)"
          >
            <PhoneIcon size={14} />
          </button>
          <span className={styles.divider} aria-hidden="true" />
          <button type="button" className={styles.tool} onClick={() => zoomBy(-1)} disabled={zoom <= ZOOM_STEPS[0] + 0.001} aria-label="축소" title="축소">
            <MinusIcon size={14} />
          </button>
          <span className={styles.zoomValue} aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className={styles.tool}
            onClick={() => zoomBy(1)}
            disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1] - 0.001}
            aria-label="확대"
            title="확대"
          >
            <PlusIcon size={14} />
          </button>
          <button
            type="button"
            className={styles.tool}
            onClick={() => applyZoom(0)}
            aria-pressed={zoomSetting === 0}
            aria-label="폭에 맞춤"
            title="폭에 맞춤"
          >
            <FitIcon size={14} />
          </button>
          <button
            type="button"
            className={styles.tool}
            onClick={() => setPanMode((v) => !v)}
            aria-pressed={panMode}
            aria-label="화면 이동 모드"
            title={panMode ? "화면 이동 끄기 (페이지 조작)" : "화면 이동 (끌어서 보기)"}
          >
            <HandIcon size={14} />
          </button>
        </div>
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
