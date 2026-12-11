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

/** mermaid 코드를 SVG 문자열로 그린다. 문법 오류면 예외를 던진다. */
export async function renderMermaid(code: string): Promise<string> {
  const mermaid = await loadMermaid();
  await mermaid.parse(code);
  const { svg } = await mermaid.render(`rotion-mermaid-${++counter}`, code);
  return svg;
}
