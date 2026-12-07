/**
 * The site's two themes, GitHub Light and One Dark Pro. Their `--tk-*` token values were derived
 * from those Shiki themes once and are kept here as plain values; `@blog/styles/theme.css` maps
 * them onto Tailwind names. The page follows the system's light or dark setting, and the reader
 * can switch.
 */

export type ThemeType = "light" | "dark";

export interface Theme {
  readonly id: string;
  readonly name: string;
  readonly type: ThemeType;
  /** Token name (without `--tk-`) to CSS value. */
  readonly tokens: Readonly<Record<string, string>>;
}

export const LIGHT_THEME: Theme = {
  id: "github-light",
  name: "GitHub Light",
  type: "light",
  tokens: {
    canvas: "#fff",
    surface: "color-mix(in oklab, #24292e 4%, #fff)",
    "surface-hover": "color-mix(in oklab, #24292e 8%, #fff)",
    "surface-active": "color-mix(in oklab, #24292e 12%, #fff)",
    elevated: "#fff",
    muted: "color-mix(in oklab, #24292e 6%, #fff)",
    overlay: "rgb(0 0 0 / 0.35)",
    "border-subtle": "color-mix(in oklab, #24292e 9%, #fff)",
    border: "color-mix(in oklab, #24292e 15%, #fff)",
    "border-strong": "color-mix(in oklab, #24292e 32%, #fff)",
    fg: "#24292e",
    "fg-muted": "color-mix(in oklab, #24292e 75%, #fff)",
    "fg-faint": "color-mix(in oklab, #24292e 52%, #fff)",
    accent: "#0366d6",
    "accent-hover": "color-mix(in oklab, #0366d6 85%, #24292e)",
    "on-accent": "#fff",
    focus: "#0366d6",
    "focus-ring": "rgb(3 102 214 / 0.18)",
    "shadow-xs": "0 1px 2px 0 rgb(0 0 0 / 0.05)",
    "shadow-popover": "0 4px 12px -2px rgb(0 0 0 / 0.08), 0 12px 32px -8px rgb(0 0 0 / 0.12)",
    "font-sans":
      '"JetBrains Mono Variable", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif',
    "font-mono": '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace',
    "gray-soft": "color-mix(in oklab, color-mix(in oklab, #24292e 55%, #fff) 12%, #fff)",
    "gray-line": "color-mix(in oklab, color-mix(in oklab, #24292e 55%, #fff) 40%, #fff)",
    "gray-solid": "color-mix(in oklab, #24292e 55%, #fff)",
    "gray-text": "color-mix(in oklab, #24292e 55%, #fff)",
    "blue-soft": "color-mix(in oklab, #0366d6 12%, #fff)",
    "blue-line": "color-mix(in oklab, #0366d6 40%, #fff)",
    "blue-solid": "#0366d6",
    "blue-text": "#0366d6",
    "green-soft": "color-mix(in oklab, #28a745 12%, #fff)",
    "green-line": "color-mix(in oklab, #28a745 40%, #fff)",
    "green-solid": "#28a745",
    "green-text": "#28a745",
    "yellow-soft": "color-mix(in oklab, #dbab09 12%, #fff)",
    "yellow-line": "color-mix(in oklab, #dbab09 40%, #fff)",
    "yellow-solid": "#dbab09",
    "yellow-text": "#dbab09",
    "orange-soft": "color-mix(in oklab, color-mix(in oklab, #d73a49 50%, #dbab09) 12%, #fff)",
    "orange-line": "color-mix(in oklab, color-mix(in oklab, #d73a49 50%, #dbab09) 40%, #fff)",
    "orange-solid": "color-mix(in oklab, #d73a49 50%, #dbab09)",
    "orange-text": "color-mix(in oklab, #d73a49 50%, #dbab09)",
    "red-soft": "color-mix(in oklab, #d73a49 12%, #fff)",
    "red-line": "color-mix(in oklab, #d73a49 40%, #fff)",
    "red-solid": "#d73a49",
    "red-text": "#d73a49",
    "purple-soft": "color-mix(in oklab, #5a32a3 12%, #fff)",
    "purple-line": "color-mix(in oklab, #5a32a3 40%, #fff)",
    "purple-solid": "#5a32a3",
    "purple-text": "#5a32a3",
  },
};

export const DARK_THEME: Theme = {
  id: "one-dark-pro",
  name: "One Dark Pro",
  type: "dark",
  tokens: {
    canvas: "#282c34",
    surface: "color-mix(in oklab, #abb2bf 4%, #282c34)",
    "surface-hover": "color-mix(in oklab, #abb2bf 8%, #282c34)",
    "surface-active": "color-mix(in oklab, #abb2bf 12%, #282c34)",
    elevated: "color-mix(in oklab, #abb2bf 8%, #282c34)",
    muted: "color-mix(in oklab, #abb2bf 6%, #282c34)",
    overlay: "rgb(0 0 0 / 0.6)",
    "border-subtle": "color-mix(in oklab, #abb2bf 9%, #282c34)",
    border: "color-mix(in oklab, #abb2bf 15%, #282c34)",
    "border-strong": "color-mix(in oklab, #abb2bf 32%, #282c34)",
    fg: "#abb2bf",
    "fg-muted": "color-mix(in oklab, #abb2bf 75%, #282c34)",
    "fg-faint": "color-mix(in oklab, #abb2bf 52%, #282c34)",
    accent: "#61afef",
    "accent-hover": "color-mix(in oklab, #61afef 85%, #abb2bf)",
    "on-accent": "#282c34",
    focus: "#61afef",
    "focus-ring": "rgb(97 175 239 / 0.25)",
    "shadow-xs": "0 1px 2px 0 rgb(0 0 0 / 0.35)",
    "shadow-popover": "0 4px 16px -2px rgb(0 0 0 / 0.45), 0 14px 36px -8px rgb(0 0 0 / 0.45)",
    "font-sans":
      '"JetBrains Mono Variable", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif',
    "font-mono": '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace',
    "gray-soft": "color-mix(in oklab, color-mix(in oklab, #abb2bf 55%, #282c34) 18%, #282c34)",
    "gray-line": "color-mix(in oklab, color-mix(in oklab, #abb2bf 55%, #282c34) 40%, #282c34)",
    "gray-solid": "color-mix(in oklab, #abb2bf 55%, #282c34)",
    "gray-text": "color-mix(in oklab, #abb2bf 55%, #282c34)",
    "blue-soft": "color-mix(in oklab, #4aa5f0 18%, #282c34)",
    "blue-line": "color-mix(in oklab, #4aa5f0 40%, #282c34)",
    "blue-solid": "#4aa5f0",
    "blue-text": "#4aa5f0",
    "green-soft": "color-mix(in oklab, #8cc265 18%, #282c34)",
    "green-line": "color-mix(in oklab, #8cc265 40%, #282c34)",
    "green-solid": "#8cc265",
    "green-text": "#8cc265",
    "yellow-soft": "color-mix(in oklab, #d18f52 18%, #282c34)",
    "yellow-line": "color-mix(in oklab, #d18f52 40%, #282c34)",
    "yellow-solid": "#d18f52",
    "yellow-text": "#d18f52",
    "orange-soft": "color-mix(in oklab, color-mix(in oklab, #e05561 50%, #d18f52) 18%, #282c34)",
    "orange-line": "color-mix(in oklab, color-mix(in oklab, #e05561 50%, #d18f52) 40%, #282c34)",
    "orange-solid": "color-mix(in oklab, #e05561 50%, #d18f52)",
    "orange-text": "color-mix(in oklab, #e05561 50%, #d18f52)",
    "red-soft": "color-mix(in oklab, #e05561 18%, #282c34)",
    "red-line": "color-mix(in oklab, #e05561 40%, #282c34)",
    "red-solid": "#e05561",
    "red-text": "#e05561",
    "purple-soft": "color-mix(in oklab, #c162de 18%, #282c34)",
    "purple-line": "color-mix(in oklab, #c162de 40%, #282c34)",
    "purple-solid": "#c162de",
    "purple-text": "#c162de",
  },
};

export const THEMES: readonly Theme[] = [LIGHT_THEME, DARK_THEME];

/**
 * Each theme's tokens as CSS custom properties under `scope[data-theme="<id>"]`. `scope` is the
 * element carrying `data-theme`: the page root on the site, a preview box in the studio.
 */
export function themeCss(scope = ":root"): string {
  return THEMES.map((theme) => {
    const values = Object.entries(theme.tokens)
      .map(([name, value]) => `--tk-${name}:${value};`)
      .join("");
    return `${scope}[data-theme="${theme.id}"]{${values}color-scheme:${theme.type};}`;
  }).join("\n");
}
