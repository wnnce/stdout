/**
 * Highlighting in the editor's code blocks: the same speed-highlight grammars and `shj-syn-*`
 * token classes the site's renderer uses, so the colors match (`@blog/styles/code.css`). Tokens
 * are computed after typing pauses and applied as decorations; the document is never touched.
 */
import { GRAMMARS, isCodeLanguage } from "@blog/document/constants";
import { tokenize } from "@speed-highlight/core";
import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface TokenRange {
  readonly from: number;
  readonly to: number;
  readonly type: string;
}

/** The highlighted stretches of some code, as offsets into it; plain text is left out. */
export async function tokenRanges(code: string, grammar: string): Promise<TokenRange[]> {
  const ranges: TokenRange[] = [];
  let offset = 0;
  await tokenize(code, grammar, (text, type) => {
    if (type && text) ranges.push({ from: offset, to: offset + text.length, type });
    offset += text.length;
  });
  return ranges;
}

/** Tokenizing waits for typing to pause this long. */
const TOKENIZE_DELAY_MS = 120;
/** Token ranges kept per grammar and source, most recently used last. */
const CACHE_SIZE = 200;
const cache = new Map<string, readonly TokenRange[]>();

function remember(key: string, ranges: readonly TokenRange[]): void {
  cache.delete(key);
  cache.set(key, ranges);
  if (cache.size <= CACHE_SIZE) return;
  const oldest = cache.keys().next().value;
  if (oldest !== undefined) cache.delete(oldest);
}

/** The grammar and cache key of a code block, or null when its language has no grammar. */
function sourceOf(node: PmNode): { grammar: string; code: string; key: string } | null {
  const language = node.attrs.language;
  const grammar = isCodeLanguage(language) ? GRAMMARS[language] : null;
  if (!grammar) return null;
  const code = node.textContent;
  return { grammar, code, key: `${grammar}\u0000${code}` };
}

/** Calls `visit` with each code block and its position. */
function eachCodeBlock(doc: PmNode, visit: (node: PmNode, pos: number) => void): void {
  doc.descendants((node, pos) => {
    if (node.type.name !== "codeBlock") return true;
    visit(node, pos);
    return false;
  });
}

const pluginKey = new PluginKey<DecorationSet>("codeHighlight");

/**
 * Decorations for every code block whose tokens are known. A block still being tokenized keeps
 * its previous decorations, moved along with the edit, so its colors do not flicker.
 */
function decorate(doc: PmNode, previous: DecorationSet | null): DecorationSet {
  const decorations: Decoration[] = [];
  eachCodeBlock(doc, (node, pos) => {
    const source = sourceOf(node);
    if (!source) return;
    const start = pos + 1;
    const end = start + node.content.size;
    const ranges = cache.get(source.key);
    if (ranges) {
      for (const range of ranges) {
        const attrs = { class: `shj-syn-${range.type}` };
        decorations.push(Decoration.inline(start + range.from, start + range.to, attrs));
      }
    } else if (previous) {
      decorations.push(...previous.find(start, end).filter((d) => d.from >= start && d.to <= end));
    }
  });
  return DecorationSet.create(doc, decorations);
}

export const CodeHighlight = Extension.create({
  name: "codeHighlight",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: pluginKey,
        state: {
          init: (_, state) => decorate(state.doc, null),
          apply: (tr, set, _old, state) =>
            tr.docChanged || tr.getMeta(pluginKey)
              ? decorate(state.doc, set.map(tr.mapping, tr.doc))
              : set,
        },
        props: { decorations: (state) => pluginKey.getState(state) },
        view: (view) => {
          let destroyed = false;
          let timer: ReturnType<typeof setTimeout> | undefined;
          const pending = new Set<string>();

          async function tokenizeMissing() {
            const missing = new Map<string, { grammar: string; code: string }>();
            eachCodeBlock(view.state.doc, (node) => {
              const source = sourceOf(node);
              if (source && !cache.has(source.key) && !pending.has(source.key)) {
                missing.set(source.key, source);
              }
            });
            if (missing.size === 0) return;
            await Promise.all(
              [...missing].map(async ([key, { grammar, code }]) => {
                pending.add(key);
                try {
                  remember(key, await tokenRanges(code, grammar));
                } catch {
                  // A grammar that fails to load leaves the block plain.
                  remember(key, []);
                } finally {
                  pending.delete(key);
                }
              }),
            );
            if (destroyed) return;
            view.dispatch(view.state.tr.setMeta(pluginKey, true).setMeta("addToHistory", false));
          }
          const schedule = () => {
            clearTimeout(timer);
            timer = setTimeout(() => void tokenizeMissing(), TOKENIZE_DELAY_MS);
          };

          schedule();
          return {
            update: (current, previous) => {
              if (!current.state.doc.eq(previous.doc)) schedule();
            },
            destroy: () => {
              destroyed = true;
              clearTimeout(timer);
            },
          };
        },
      }),
    ];
  },
});
