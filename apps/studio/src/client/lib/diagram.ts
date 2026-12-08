/**
 * Mermaid diagrams in the editor, drawn the way readers see them. The site draws most diagram
 * types itself with beautiful-mermaid (`@blog/document/mermaid`); the editor does the same in a
 * worker and stores nothing for them. Only types it cannot draw keep official Mermaid's light and
 * dark SVGs in the document, which readers then see instead.
 */
import { LruCache } from "@blog/document/cache";
import { callWorker } from "./worker-rpc";

const CACHED_DIAGRAMS = 200;
const drawn = new LruCache<Promise<string | null>>(CACHED_DIAGRAMS);

const drawInWorker = callWorker<string, string | null>(
  () => new Worker(new URL("./mermaid-worker.ts", import.meta.url), { type: "module" }),
  "图表渲染失败",
);

/** The SVG readers see for `code`, or null when the site cannot draw it (nor the worker run). */
export async function drawDiagram(code: string): Promise<string | null> {
  const source = code.trim();
  if (!source) return null;
  return drawn.get(source, () => drawInWorker(source).catch(() => null));
}

type MermaidApi = typeof import("mermaid").default;
let mermaidLoader: Promise<MermaidApi> | undefined;
let officialQueue: Promise<unknown> = Promise.resolve();
let renders = 0;

/** Official Mermaid's light and dark SVGs. It keeps global configuration: one render at a time. */
async function renderOfficial(code: string): Promise<{ light: string; dark: string }> {
  mermaidLoader ??= import("mermaid").then((module) => module.default);
  const task = officialQueue.then(async () => {
    const mermaid = await mermaidLoader;
    if (!mermaid) throw new Error("mermaid failed to load");
    const render = async (theme: "default" | "dark") => {
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme });
      renders += 1;
      const { svg } = await mermaid.render(`mermaid-${renders}`, code);
      return svg;
    };
    return { light: await render("default"), dark: await render("dark") };
  });
  officialQueue = task.catch(() => undefined);
  return task;
}

export interface DiagramAttrs {
  readonly code: string;
  readonly svgLight: string | null;
  readonly svgDark: string | null;
}

export interface DiagramRenderers {
  readonly draw: (code: string) => Promise<string | null>;
  readonly official: (code: string) => Promise<{ light: string; dark: string }>;
}

/**
 * What a diagram node stores for `code`: no SVGs when the site draws it, else official Mermaid's
 * as the fallback. `error` says why neither could draw it; readers then see the source.
 */
export async function diagramAttrs(
  code: string,
  renderers: DiagramRenderers = { draw: drawDiagram, official: renderOfficial },
): Promise<{ attrs: DiagramAttrs; error: string | null }> {
  if (!code.trim()) {
    return { attrs: { code, svgLight: null, svgDark: null }, error: null };
  }
  if (await renderers.draw(code)) {
    return { attrs: { code, svgLight: null, svgDark: null }, error: null };
  }
  try {
    const { light, dark } = await renderers.official(code);
    return { attrs: { code, svgLight: light, svgDark: dark }, error: null };
  } catch (reason) {
    const error = reason instanceof Error ? reason.message : String(reason);
    return { attrs: { code, svgLight: null, svgDark: null }, error };
  }
}
