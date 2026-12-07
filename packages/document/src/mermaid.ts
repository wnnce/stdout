/**
 * Mermaid diagrams as readers see them: beautiful-mermaid draws flowcharts, state, sequence,
 * class, ER and XY charts without a DOM, with token colors (the `--tk-*` values of
 * `@blog/styles/theme.css`), so one SVG follows every theme. Other diagram types fall back to the
 * SVGs the editor saved with official Mermaid. The site renders with this at build time and the
 * studio's editor in a worker, so both show the same picture.
 */
import { renderMermaidSVG } from "beautiful-mermaid";
import { LruCache } from "./cache";

const MERMAID_COLORS = {
  bg: "var(--tk-canvas)",
  fg: "var(--tk-fg)",
  line: "var(--tk-fg-faint)",
  accent: "var(--tk-accent)",
  muted: "var(--tk-fg-muted)",
  surface: "var(--tk-surface)",
  border: "var(--tk-border-strong)",
};

/** Drawing is the expensive part; the studio runs for long, so the cache is bounded. */
const CACHED_DIAGRAMS = 2000;
const diagrams = new LruCache<string | null>(CACHED_DIAGRAMS);

/** Draws with beautiful-mermaid; null for diagram types or syntax it cannot handle. */
export function renderMermaid(code: string): string | null {
  const source = code.trim();
  if (!source) return null;
  return diagrams.get(source, () => draw(source));
}

function draw(source: string): string | null {
  try {
    return sanitizeSvg(
      renderMermaidSVG(source, { ...MERMAID_COLORS, font: "inherit", transparent: true }),
    );
  } catch {
    return null;
  }
}

/** Saved Mermaid output was produced in the author's browser; drop anything that could run script. */
export function sanitizeSvg(svg: unknown): string | null {
  if (typeof svg !== "string" || !svg.trimStart().startsWith("<svg")) return null;
  return svg
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href\s*=\s*["'])\s*javascript:[^"']*/gi, "$1#");
}
