/**
 * Code highlighting with speed-highlight: small regex grammars, token classes (`shj-syn-*`)
 * colored by one fixed dark palette (`@blog/styles/code.css`), whatever the page's theme.
 */
import { highlightHTML, type ShjBuiltinLanguage } from "@speed-highlight/core";
import { LruCache } from "./cache";
import type { CodeLanguage } from "./constants";
import { escapeHtml } from "./html";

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

/** Highlighted code per grammar and source; a post renders once per locale and for the feed. */
const highlighted = new LruCache<Promise<string>>(2000);

/** Code as HTML: every character escaped, tokens wrapped in `<span class="shj-syn-…">`. */
export function highlightCode(code: string, language: CodeLanguage): Promise<string> {
  const grammar = GRAMMARS[language];
  if (!grammar) return Promise.resolve(escapeHtml(code));
  return highlighted.get(`${grammar}\u0000${code}`, () =>
    highlightHTML(code, grammar, { block: false }).catch(() => escapeHtml(code)),
  );
}
