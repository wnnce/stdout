/**
 * Choices shared by the editor (menus), the server renderer and `styles/content.css`.
 * The colors are the content tints defined in `styles/tokens.css`.
 */
import type { ShjBuiltinLanguage } from "@speed-highlight/core";
export const BLOCK_COLORS = ["gray", "blue", "green", "yellow", "orange", "red", "purple"] as const;
export type BlockColor = (typeof BLOCK_COLORS)[number];

export function isBlockColor(value: unknown): value is BlockColor {
  return typeof value === "string" && (BLOCK_COLORS as readonly string[]).includes(value);
}

export const DEFAULT_CALLOUT = { color: "blue" as BlockColor, emoji: "💡" };

/** Valid percentage range for a resized image; 100% (full width) is stored as unset. */
export const IMAGE_SIZE_MIN = 15;
export const IMAGE_SIZE_MAX = 100;

export function parseImageSize(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= IMAGE_SIZE_MIN && n < IMAGE_SIZE_MAX ? n : null;
}

/** Valid display aspect-ratio (`width / height`) range for a cropped image frame. */
export const IMAGE_RATIO_MIN = 0.25;
export const IMAGE_RATIO_MAX = 5;

export function parseImageRatio(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < IMAGE_RATIO_MIN || n > IMAGE_RATIO_MAX) return null;
  return Math.round(n * 1000) / 1000;
}

/** Languages offered in the code block picker; anything else renders as plain text. */
export const CODE_LANGUAGES = [
  "plaintext",
  "bash",
  "c",
  "cpp",
  "css",
  "diff",
  "go",
  "html",
  "java",
  "javascript",
  "json",
  "jsx",
  "kotlin",
  "lua",
  "markdown",
  "python",
  "rust",
  "sql",
  "swift",
  "toml",
  "tsx",
  "typescript",
  "vue",
  "yaml",
] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export function isCodeLanguage(value: unknown): value is CodeLanguage {
  return typeof value === "string" && (CODE_LANGUAGES as readonly string[]).includes(value);
}

/**
 * The grammar for each language the editor offers. speed-highlight has none for C++, JSX/TSX,
 * Kotlin, Swift or Vue: the nearest one stands in where it reads well (C, JS/TS, HTML), and the
 * rest are shown as plain text.
 */
export const GRAMMARS: Readonly<Record<CodeLanguage, ShjBuiltinLanguage | null>> = {
  plaintext: null,
  bash: "bash",
  c: "c",
  cpp: "c",
  css: "css",
  diff: "diff",
  go: "go",
  html: "html",
  java: "java",
  javascript: "js",
  json: "json",
  jsx: "js",
  kotlin: null,
  lua: "lua",
  markdown: "md",
  python: "py",
  rust: "rs",
  sql: "sql",
  swift: null,
  toml: "toml",
  tsx: "ts",
  typescript: "ts",
  vue: "html",
  yaml: "yaml",
};
