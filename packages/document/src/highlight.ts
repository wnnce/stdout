/**
 * Code highlighting with speed-highlight: small regex grammars, token classes (`shj-syn-*`)
 * colored by light and dark palettes (`@blog/styles/code.css`) following the active theme.
 */
import { highlightHTML } from "@speed-highlight/core";
import { LruCache } from "./cache";
import { type CodeLanguage, GRAMMARS } from "./constants";
import { escapeHtml } from "./html";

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
