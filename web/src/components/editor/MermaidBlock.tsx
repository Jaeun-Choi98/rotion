import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { dependsOnWidth, renderMermaid, svgSize } from "../../utils/mermaid";
import { FitIcon, MinusIcon, PlusIcon } from "../icons";
import styles from "./MermaidBlock.module.css";

export const MERMAID_SAMPLE = `flowchart LR
  A[시작] --> B{조건}
  B -->|예| C[처리]
  B -->|아니오| D[종료]`;

type RenderState = { kind: "empty" } | { kind: "loading" } | { kind: "ok"; svg: string } | { kind: "error"; message: string };

/** code 가 바뀌면 (디바운스 후) 다이어그램을 다시 그린다. 간트 차트는 width 기준으로 그린다. */
function useMermaidSvg(code: string, delay: number, width: number): RenderState {
  const [state, setState] = useState<RenderState>(code.trim() ? { kind: "loading" } : { kind: "empty" });
  const needsWidth = dependsOnWidth(code);
  const renderWidth = needsWidth ? width : 0;

  useEffect(() => {
    if (!code.trim()) {
      setState({ kind: "empty" });
      return;
    }
    // 블록 폭을 재기 전에는 그리지 않는다 (화면 전체 폭으로 한 번 그렸다가 다시 그리지 않게)
    if (needsWidth && renderWidth <= 0) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      renderMermaid(code, renderWidth)
        .then((svg) => !cancelled && setState({ kind: "ok", svg }))
        .catch((err: unknown) => {
          if (cancelled) return;
          const message = err instanceof Error ? err.message : "다이어그램을 그리지 못했습니다.";
          setState({ kind: "error", message: `다이어그램 문법 오류\n${message.split("\n").slice(0, 3).join("\n")}` });
        });
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, delay, needsWidth, renderWidth]);

  return state;
}

/**
 * 요소의 안쪽 폭(패딩 제외)을 추적한다. 스크롤바가 생겨도 바뀌지 않도록 바깥 크기 기준으로 잰다.
 * 편집/보기 전환으로 요소가 바뀌어도 따라가도록 콜백 ref 를 돌려준다.
 */
function useContentWidth<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const cs = getComputedStyle(el);
      const inner =
        el.offsetWidth -
        parseFloat(cs.paddingLeft) -
        parseFloat(cs.paddingRight) -
        parseFloat(cs.borderLeftWidth) -
        parseFloat(cs.borderRightWidth);
      const next = Math.max(0, Math.floor(inner));
      setWidth((prev) => (prev === next ? prev : next));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, width, el] as const;
}

function Diagram({ state, emptyText, zoom }: { state: RenderState; emptyText: string; zoom: number | null }) {
  switch (state.kind) {
    case "empty":
      return <span className={styles.placeholder}>{emptyText}</span>;
    case "loading":
      return <span className={styles.placeholder}>다이어그램을 그리는 중...</span>;
    case "error":
      return (
        <span className={styles.error} role="alert">
          {state.message}
        </span>
      );
    case "ok": {
      // securityLevel "strict" 로 mermaid 가 출력을 정제한다
      const size = svgSize(state.svg);
      if (!size || zoom === null) return <div className={styles.svg} dangerouslySetInnerHTML={{ __html: state.svg }} />;
      return (
        <div
          className={styles.svgSized}
          style={{ width: Math.floor(size.w * zoom), height: Math.floor(size.h * zoom) }}
          dangerouslySetInnerHTML={{ __html: state.svg }}
        />
      );
    }
  }
}

/** 위아래로 스크롤되는 가장 가까운 상위 요소 (문서 본문 영역) */
function verticalScroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : null;
}

/** 다이어그램이 보이는 화면(문서 스크롤 영역)보다 긴지 */
function isTallerThanScreen(el: HTMLElement): boolean {
  const scroller = verticalScroller(el);
  return scroller !== null && el.getBoundingClientRect().height > scroller.clientHeight;
}

/** 이만큼(px) 이상 움직여야 끌기로 본다. 그보다 작으면 클릭(편집 열기) */
const PAN_THRESHOLD = 4;

/** .diagram 의 좌우 패딩 (var(--space-3)) */
const DIAGRAM_PADDING = 12;

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 3];

/** 영역 폭에 맞춘 배율 (원래 크기보다 키우지는 않는다) */
function fitZoomOf(state: RenderState, available: number): number | null {
  if (state.kind !== "ok" || available <= 0) return null;
  const size = svgSize(state.svg);
  return size ? Math.min(1, available / size.w) : null;
}

const INDENT = "  ";

/**
 * Tab: 커서 위치에 들여쓰기를 넣거나, 여러 줄을 선택했으면 그 줄들을 들여쓴다.
 * Shift+Tab: 커서가 있는 줄(또는 선택한 줄들)의 들여쓰기를 한 단계 뺀다.
 * execCommand("insertText") 로 바꿔야 브라우저 되돌리기(Ctrl+Z)와 onChange 가 그대로 동작한다.
 */
function indentLines(textarea: HTMLTextAreaElement, outdent: boolean) {
  const { value, selectionStart: start, selectionEnd: end } = textarea;

  if (!outdent && start === end) {
    document.execCommand("insertText", false, INDENT);
    return;
  }

  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  // 선택이 다음 줄 맨 앞에서 끝나면 그 줄은 포함하지 않는다
  const lastChar = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const nextBreak = value.indexOf("\n", lastChar);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(lineStart, lineEnd).split("\n");

  let firstDelta = 0;
  let totalDelta = 0;
  const changed = lines.map((line, i) => {
    let delta: number;
    let next: string;
    if (outdent) {
      const removed = line.match(/^( {1,2}|\t)/)?.[0].length ?? 0;
      next = line.slice(removed);
      delta = -removed;
    } else {
      next = INDENT + line;
      delta = INDENT.length;
    }
    if (i === 0) firstDelta = delta;
    totalDelta += delta;
    return next;
  });
  if (totalDelta === 0) return;

  textarea.setSelectionRange(lineStart, lineEnd);
  document.execCommand("insertText", false, changed.join("\n"));
  const newStart = Math.max(lineStart, start + firstDelta);
  textarea.setSelectionRange(start === end ? newStart : lineStart, start === end ? newStart : end + totalDelta);
}

interface MermaidViewProps {
  code: string;
  /** 0 이면 블록 폭에 맞춤 */
  zoom: number;
  editable: boolean;
  onChange: (code: string) => void;
  onZoomChange: (zoom: number) => void;
}

/** 평소에는 다이어그램, 클릭하면 코드 편집 + 미리보기 */
export function MermaidView({ code, zoom: savedZoom, editable, onChange, onZoomChange }: MermaidViewProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(code);
  // 읽기 전용이어도 보는 사람이 배율을 바꿔 볼 수 있다 (저장은 편집 가능할 때만)
  const [zoomSetting, setZoomSetting] = useState(savedZoom);
  const saveTimer = useRef<number | undefined>(undefined);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [blockRef, blockWidth] = useContentWidth<HTMLDivElement>();
  const [viewRef, viewWidth, viewEl] = useContentWidth<HTMLDivElement>();
  const [previewRef, previewWidth] = useContentWidth<HTMLDivElement>();
  const pan = useRef<{ x: number; y: number; left: number; top: number; scroller: HTMLElement | null; moved: boolean } | null>(null);
  // 다이어그램이 보이는 화면보다 길어서 위아래로 끌어 볼 만한지 (마우스를 올릴 때 잰다)
  const [tall, setTall] = useState(false);
  const suppressClick = useRef(false);
  const [panning, setPanning] = useState(false);

  // 외부(다른 사용자 내용 불러오기 등)에서 code 가 바뀌면 편집 중이 아닐 때 반영
  useEffect(() => {
    if (!editing) setDraft(code);
  }, [code, editing]);

  useEffect(() => setZoomSetting(savedZoom), [savedZoom]);

  // 편집을 열면 커서를 코드 끝에 둔다
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!editing || !textarea) return;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }, [editing]);

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  // 간트 차트는 다이어그램 영역 폭(블록 폭 - 여백)으로 그린다
  const renderWidth = Math.max(0, blockWidth - DIAGRAM_PADDING * 2);
  const view = useMermaidSvg(code, 0, renderWidth);
  const preview = useMermaidSvg(draft, 300, renderWidth);

  // 확대·축소, 다시 그리기, 창 크기 변경 직후에도 화면보다 긴지 다시 재서 커서(손 모양)를 바로 맞춘다
  useLayoutEffect(() => {
    if (!viewEl) return;
    const measure = () => {
      const next = isTallerThanScreen(viewEl);
      setTall((prev) => (prev === next ? prev : next));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [viewEl, zoomSetting, view, viewWidth]);

  const commit = (value: string) => {
    window.clearTimeout(saveTimer.current);
    if (value !== code) onChange(value);
  };

  const handleDraft = (value: string) => {
    setDraft(value);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => onChange(value), 500);
  };

  const close = () => {
    commit(draft);
    setEditing(false);
  };

  if (editing && editable) {
    return (
      <div ref={blockRef} className={styles.block} contentEditable={false}>
        <div className={styles.editor}>
          <div className={styles.editorHeader}>
            <span>Mermaid 코드</span>
            <button type="button" className="btn" onClick={close}>
              완료
            </button>
          </div>
          <textarea
            ref={textareaRef}
            className={styles.code}
            aria-label="Mermaid 코드"
            spellCheck={false}
            value={draft}
            onChange={(e) => handleDraft(e.target.value)}
            // 에디터(ProseMirror)가 키 입력을 가로채지 않도록 한다
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") close();
              if (e.key === "Tab" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                indentLines(e.currentTarget, e.shiftKey);
              }
            }}
            onPaste={(e) => e.stopPropagation()}
            onBlur={() => commit(draft)}
          />
          {/* 미리보기는 항상 폭에 맞춰 보여준다 */}
          <div ref={previewRef} className={styles.diagram} style={{ overflowX: "hidden" }}>
            <Diagram state={preview} emptyText="코드를 입력하면 미리보기가 표시됩니다" zoom={fitZoomOf(preview, previewWidth)} />
          </div>
        </div>
      </div>
    );
  }

  const fitZoom = fitZoomOf(view, viewWidth);
  const zoom = fitZoom === null ? null : zoomSetting > 0 ? zoomSetting : fitZoom;
  // 맞춤 이하 배율이면 영역 안에 다 들어가므로 스크롤바를 두지 않는다 (소수점 오차로 1px 넘쳐 스크롤바가 생기지 않게)
  // 확대해서 블록보다 넓으면 좌우로, 화면보다 길면 위아래로 끌어서 이동할 수 있다
  const wide = zoom !== null && fitZoom !== null && zoom > fitZoom + 0.001;
  const pannable = wide || tall;
  const overflowX = wide ? "auto" : "hidden";

  const checkTall = (el: HTMLElement) => {
    const next = isTallerThanScreen(el);
    setTall((prev) => (prev === next ? prev : next));
    return next;
  };

  // 끌어서 좌우는 다이어그램 영역을, 위아래는 문서(스크롤 영역)를 움직인다.
  // 조금이라도 끌었으면 이어지는 click 은 무시해 편집창이 열리지 않게 한다 (그냥 클릭하면 지금처럼 편집).
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    suppressClick.current = false;
    if (e.button !== 0 || e.pointerType === "touch") return;
    // 배율을 바꾼 뒤 마우스를 떼지 않고 바로 누를 수도 있으니 길이를 다시 잰다
    if (!wide && !checkTall(e.currentTarget)) return;
    // 기본 동작(글자 선택 시작)을 막는다. click 은 그대로 발생한다.
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const scroller = verticalScroller(e.currentTarget);
    pan.current = {
      x: e.clientX,
      y: e.clientY,
      left: e.currentTarget.scrollLeft,
      top: scroller?.scrollTop ?? 0,
      scroller,
      moved: false,
    };
    setPanning(true);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pan.current;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > PAN_THRESHOLD || Math.abs(dy) > PAN_THRESHOLD) p.moved = true;
    if (!p.moved) return;
    if (wide) e.currentTarget.scrollLeft = p.left - dx;
    if (p.scroller) p.scroller.scrollTop = p.top - dy;
  };
  const endPan = () => {
    if (!pan.current) return;
    suppressClick.current = pan.current.moved;
    pan.current = null;
    setPanning(false);
  };
  const onClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (editable) setEditing(true);
  };

  const applyZoom = (next: number) => {
    setZoomSetting(next);
    if (editable) onZoomChange(next);
  };
  const zoomBy = (dir: 1 | -1) => {
    if (zoom === null) return;
    const steps = dir > 0 ? ZOOM_STEPS.filter((z) => z > zoom + 0.001) : ZOOM_STEPS.filter((z) => z < zoom - 0.001).reverse();
    if (steps.length > 0) applyZoom(steps[0]);
  };

  return (
    <div ref={blockRef} className={styles.block} contentEditable={false}>
      <div
        ref={viewRef}
        className={`${styles.diagram} ${editable ? styles.diagramEditable : ""}`}
        style={{ overflowX, cursor: pannable ? (panning ? "grabbing" : "grab") : undefined }}
        role={editable ? "button" : undefined}
        tabIndex={editable ? 0 : undefined}
        aria-label={editable ? "Mermaid 다이어그램 편집" : "Mermaid 다이어그램"}
        title={editable ? (pannable ? "클릭해서 편집, 끌어서 이동" : "클릭해서 편집") : pannable ? "끌어서 이동" : undefined}
        onClick={onClick}
        onPointerEnter={(e) => checkTall(e.currentTarget)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onKeyDown={(e) => {
          if (editable && e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            setEditing(true);
          }
        }}
      >
        <Diagram state={view} emptyText={editable ? "클릭해서 Mermaid 다이어그램을 입력하세요" : "빈 다이어그램"} zoom={zoom} />
      </div>
      {zoom !== null && (
        <div
          className={styles.tools}
          role="toolbar"
          aria-label="다이어그램 크기 조절"
          // 누르는 순간 에디터가 포커스를 가져가며 블록으로 스크롤하면 버튼이 마우스 아래에서 벗어나 클릭이 안 된다
          onMouseDown={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className={styles.tool}
            onClick={() => zoomBy(-1)}
            disabled={zoom <= ZOOM_STEPS[0] + 0.001}
            aria-label="축소"
            title="축소"
          >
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
        </div>
      )}
    </div>
  );
}
