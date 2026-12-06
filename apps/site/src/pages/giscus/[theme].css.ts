import type { APIRoute, GetStaticPaths } from "astro";
import { getThemes } from "../../lib/content";
import type { ResolvedTheme } from "@blog/document/themes";

export const getStaticPaths = (async () => {
  const themes = await getThemes();
  return themes.map((theme) => ({ params: { theme: theme.id }, props: { theme } }));
}) satisfies GetStaticPaths;

/**
 * A Giscus stylesheet per terminal theme. Giscus themes are built on GitHub's Primer variables;
 * these map them to the theme's tokens (modeled on multiterm-astro's `giscus/[theme].css.ts`).
 */
export const GET: APIRoute<{ theme: ResolvedTheme }> = ({ props }) => {
  const k = props.theme.tokens;
  const v = (name: string) => k[name] ?? "inherit";
  const css = `
main {
  --color-canvas-default: ${v("canvas")};
  --color-canvas-overlay: ${v("surface")};
  --color-canvas-inset: ${v("surface")};
  --color-canvas-subtle: ${v("surface")};
  --color-fg-default: ${v("fg")};
  --color-fg-muted: ${v("fg-muted")};
  --color-fg-subtle: ${v("fg-faint")};
  --color-border-default: ${v("border")};
  --color-border-muted: ${v("border-subtle")};
  --color-neutral-muted: ${v("surface-hover")};
  --color-accent-fg: ${v("accent")};
  --color-accent-emphasis: ${v("accent")};
  --color-accent-muted: ${v("blue-line")};
  --color-accent-subtle: ${v("blue-soft")};
  --color-success-fg: ${v("green-text")};
  --color-attention-fg: ${v("yellow-text")};
  --color-danger-fg: ${v("red-text")};
  --color-btn-text: ${v("fg")};
  --color-btn-bg: ${v("surface")};
  --color-btn-border: ${v("border")};
  --color-btn-hover-bg: ${v("surface-hover")};
  --color-btn-primary-text: ${v("on-accent")};
  --color-btn-primary-bg: ${v("accent")};
  --color-btn-primary-hover-bg: ${v("accent-hover")};
  --color-primer-border-active: ${v("accent")};
  --color-segmented-control-bg: ${v("surface")};
  --color-segmented-control-button-bg: ${v("canvas")};
  --color-social-reaction-bg-hover: ${v("surface-hover")};
  --color-social-reaction-bg-reacted-hover: ${v("blue-soft")};
  --color-prettylights-syntax-comment: ${v("fg-faint")};
  --color-prettylights-syntax-keyword: ${v("red-text")};
  --color-prettylights-syntax-string: ${v("blue-text")};
  --color-prettylights-syntax-entity: ${v("purple-text")};
  --color-prettylights-syntax-constant: ${v("blue-text")};
  --color-prettylights-syntax-variable: ${v("orange-text")};
  color-scheme: ${props.theme.type};
}
main .gsc-loading-image { background-image: none; }
.gsc-reactions-count, .gsc-comment-box-tabs { font-family: ui-monospace, monospace; }
`;
  return new Response(css, { headers: { "Content-Type": "text/css; charset=utf-8" } });
};
