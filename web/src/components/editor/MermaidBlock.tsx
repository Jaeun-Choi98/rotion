import { useEffect, useRef, useState } from "react";
import { renderMermaid } from "../../utils/mermaid";
import styles from "./MermaidBlock.module.css";

export const MERMAID_SAMPLE = `flowchart LR
  A[시작] --> B{조건}
  B -->|예| C[처리]
  B -->|아니오| D[종료]`;

type RenderState = { kind: "empty" } | { kind: "loading" } | { kind: "ok"; svg: string } | { kind: "error"; message: string };

/** code 가 바뀌면 (디바운스 후) 다이어그램을 다시 그린다 */
function useMermaidSvg(code: string, delay: number): RenderState {
  const [state, setState] = useState<RenderState>(code.trim() ? { kind: "loading" } : { kind: "empty" });

  useEffect(() => {
    if (!code.trim()) {
      setState({ kind: "empty" });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      renderMermaid(code)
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
  }, [code, delay]);

  return state;
}

function Diagram({ state, emptyText }: { state: RenderState; emptyText: string }) {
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
    case "ok":
      // securityLevel "strict" 로 mermaid 가 출력을 정제한다
      return <div className={styles.svg} dangerouslySetInnerHTML={{ __html: state.svg }} />;
  }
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
  editable: boolean;
  onChange: (code: string) => void;
}

/** 평소에는 다이어그램, 클릭하면 코드 편집 + 미리보기 */
export function MermaidView({ code, editable, onChange }: MermaidViewProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(code);
  const saveTimer = useRef<number | undefined>(undefined);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 외부(다른 사용자 내용 불러오기 등)에서 code 가 바뀌면 편집 중이 아닐 때 반영
  useEffect(() => {
    if (!editing) setDraft(code);
  }, [code, editing]);

  // 편집을 열면 커서를 코드 끝에 둔다
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!editing || !textarea) return;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }, [editing]);

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  const view = useMermaidSvg(code, 0);
  const preview = useMermaidSvg(draft, 300);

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
      <div className={styles.block} contentEditable={false}>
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
          <div className={styles.diagram}>
            <Diagram state={preview} emptyText="코드를 입력하면 미리보기가 표시됩니다" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.block} contentEditable={false}>
      <div
        className={`${styles.diagram} ${editable ? styles.diagramEditable : ""}`}
        role={editable ? "button" : undefined}
        tabIndex={editable ? 0 : undefined}
        aria-label={editable ? "Mermaid 다이어그램 편집" : "Mermaid 다이어그램"}
        title={editable ? "클릭해서 편집" : undefined}
        onClick={() => editable && setEditing(true)}
        onKeyDown={(e) => {
          if (editable && e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            setEditing(true);
          }
        }}
      >
        <Diagram state={view} emptyText={editable ? "클릭해서 Mermaid 다이어그램을 입력하세요" : "빈 다이어그램"} />
      </div>
    </div>
  );
}
