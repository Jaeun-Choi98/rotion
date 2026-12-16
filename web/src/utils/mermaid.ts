// mermaid 는 크기가 커서 다이어그램을 처음 그릴 때만 불러온다 (별도 청크).
type MermaidModule = typeof import("mermaid").default;

let loader: Promise<MermaidModule> | null = null;
let counter = 0;

function loadMermaid(): Promise<MermaidModule> {
  if (!loader) {
    loader = import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        // 다이어그램 안의 HTML/스크립트를 허용하지 않는다
        securityLevel: "strict",
        theme: "neutral",
        fontFamily: 'system-ui, -apple-system, "Malgun Gothic", sans-serif',
        suppressErrorRendering: true,
      });
      return mermaid;
    });
  }
  return loader;
}

/** 블록 폭에 맞춰 그려야 하는 다이어그램(간트)인지. 나머지는 폭과 상관없이 같은 크기로 그려진다. */
export function dependsOnWidth(code: string): boolean {
  return /^\s*(?:---[\s\S]*?---\s*)?(?:%%.*\n\s*)*gantt\b/.test(code);
}

/**
 * mermaid 코드를 SVG 문자열로 그린다. 문법 오류면 예외를 던진다.
 * width 를 주면 그 폭의 임시 영역 안에서 그린다. 간트 차트는 감싼 요소의 폭을 기준으로 그리므로,
 * 주지 않으면 화면 전체 폭으로 그려져 블록에 넣을 때 크게 줄어든다.
 */
export async function renderMermaid(code: string, width = 0): Promise<string> {
  const mermaid = await loadMermaid();
  await mermaid.parse(code);
  const id = `rotion-mermaid-${++counter}`;
  if (width <= 0) return (await mermaid.render(id, code)).svg;

  const host = document.createElement("div");
  host.style.cssText = `position:absolute;left:-100000px;top:0;width:${Math.round(width)}px;visibility:hidden`;
  document.body.appendChild(host);
  try {
    return (await mermaid.render(id, code, host)).svg;
  } finally {
    host.remove();
  }
}

/** SVG 의 원래 크기(viewBox). 배율 계산에 쓴다. */
export function svgSize(svg: string): { w: number; h: number } | null {
  const m = svg.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/);
  if (!m) return null;
  const w = parseFloat(m[1]);
  const h = parseFloat(m[2]);
  return w > 0 && h > 0 ? { w, h } : null;
}
