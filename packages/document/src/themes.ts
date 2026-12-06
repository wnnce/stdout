/**
 * Terminal themes: every color on the site comes from a Shiki theme (the multiterm-astro idea).
 * For each configured theme this builds the `--tk-*` token values that `@blog/styles/theme.css`
 * maps onto Tailwind names, plus the rule that picks the theme's Shiki token colors.
 */
import { type BundledTheme, bundledThemes } from "shiki";

export type ThemeType = "light" | "dark";

export interface ResolvedTheme {
  id: string;
  name: string;
  type: ThemeType;
  /** Token name (without `--tk-`) to CSS value. */
  tokens: Record<string, string>;
}

/** Terminal palettes for themes that define no ANSI colors. */
interface Ansi {
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
}

const FALLBACK_ANSI: Record<ThemeType, Ansi> = {
  light: {
    red: "#cf222e",
    green: "#116329",
    yellow: "#9a6700",
    blue: "#0969da",
    magenta: "#8250df",
    cyan: "#1b7c83",
  },
  dark: {
    red: "#ff7b72",
    green: "#7ee787",
    yellow: "#e3b341",
    blue: "#79c0ff",
    magenta: "#d2a8ff",
    cyan: "#76e3ea",
  },
};

export const SANS_STACK =
  '"JetBrains Mono Variable", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
export const MONO_STACK =
  '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace';

function mix(color: string, percent: number, base: string): string {
  return `color-mix(in oklab, ${color} ${percent}%, ${base})`;
}

export function isBundledTheme(name: string): name is BundledTheme {
  return name in bundledThemes;
}

export async function resolveTheme(name: string): Promise<ResolvedTheme> {
  if (!isBundledTheme(name)) throw new Error(`Unknown Shiki theme in site.json: ${name}`);
  const theme = (await bundledThemes[name]()).default;
  const type: ThemeType = theme.type === "light" ? "light" : "dark";
  const colors = (theme.colors ?? {}) as Record<string, string>;
  const bg = colors["editor.background"] ?? (type === "light" ? "#ffffff" : "#1e1e1e");
  const fg = colors["editor.foreground"] ?? (type === "light" ? "#24292e" : "#e1e4e8");
  const ansi = (key: string) => colors[`terminal.ansi${key[0]?.toUpperCase()}${key.slice(1)}`];
  const fallback = FALLBACK_ANSI[type];
  const palette = {
    red: ansi("red") ?? fallback.red,
    green: ansi("green") ?? fallback.green,
    yellow: ansi("yellow") ?? fallback.yellow,
    blue: ansi("blue") ?? fallback.blue,
    magenta: ansi("magenta") ?? fallback.magenta,
  };
  const accent =
    colors["textLink.foreground"] ??
    colors.focusBorder ??
    colors["button.background"] ??
    palette.blue;

  const tints: Record<string, string> = {
    gray: mix(fg, 55, bg),
    blue: palette.blue,
    green: palette.green,
    yellow: palette.yellow,
    orange: mix(palette.red, 50, palette.yellow),
    red: palette.red,
    purple: palette.magenta,
  };

  const tokens: Record<string, string> = {
    canvas: bg,
    surface: mix(fg, 4, bg),
    "surface-hover": mix(fg, 8, bg),
    "surface-active": mix(fg, 12, bg),
    muted: mix(fg, 6, bg),
    overlay: type === "light" ? "rgb(0 0 0 / 0.35)" : "rgb(0 0 0 / 0.6)",
    "border-subtle": mix(fg, 9, bg),
    border: mix(fg, 15, bg),
    "border-strong": mix(fg, 32, bg),
    fg,
    "fg-muted": mix(fg, 75, bg),
    "fg-faint": mix(fg, 52, bg),
    accent,
    "accent-hover": mix(accent, 85, fg),
    "on-accent": bg,
    focus: accent,
    "shadow-popover":
      type === "light"
        ? "0 4px 12px -2px rgb(0 0 0 / 0.08), 0 12px 32px -8px rgb(0 0 0 / 0.12)"
        : "0 4px 16px -2px rgb(0 0 0 / 0.45), 0 14px 36px -8px rgb(0 0 0 / 0.45)",
    "font-sans": SANS_STACK,
    "font-mono": MONO_STACK,
  };
  for (const [tint, color] of Object.entries(tints)) {
    tokens[`${tint}-soft`] = mix(color, type === "light" ? 12 : 18, bg);
    tokens[`${tint}-line`] = mix(color, 40, bg);
    tokens[`${tint}-solid`] = color;
    tokens[`${tint}-text`] = color;
  }
  return { id: name, name: theme.displayName ?? name, type, tokens };
}

/**
 * CSS for all themes: tokens per `[data-theme]`, and the Shiki variable each one uses. `scope`
 * is the element carrying `data-theme`: the page root on the site, a preview box in the studio.
 */
export function themeCss(themes: ResolvedTheme[], scope = ":root"): string {
  const lines: string[] = [];
  for (const theme of themes) {
    const selector = `${scope}[data-theme="${theme.id}"]`;
    const values = Object.entries(theme.tokens)
      .map(([name, value]) => `--tk-${name}:${value};`)
      .join("");
    lines.push(`${selector}{${values}color-scheme:${theme.type};}`);
    lines.push(`${selector} .shiki span{color:var(--shiki-${theme.id});}`);
  }
  return lines.join("\n");
}

/** `{ id: shikiName }` for the renderer: the CSS variables are named after the theme ids. */
export function codeThemes(themes: ResolvedTheme[]): Record<string, string> {
  return Object.fromEntries(themes.map((theme) => [theme.id, theme.id]));
}
