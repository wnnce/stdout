/**
 * Highlighting in the editor's code blocks: the same speed-highlight grammars and `shj-syn-*`
 * token classes the site's renderer uses, so the colors match (`@blog/styles/code.css`). Tokens
 * are computed after typing pauses and applied as decorations; the document is never touched.
 */
import { GRAMMARS, isCodeLanguage } from "@blog/document/constants";
import { tokenize } from "@speed-highlight/core";
import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { AttrStep } from "@tiptap/pm/transform";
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

/**
 * Tokenizes the code blocks of `doc` whose tokens are not cached (or being computed, in
 * `pending`); resolves with the cache keys it added.
 */
export async function tokenizeMissing(
  doc: PmNode,
  pending: Set<string>,
): Promise<ReadonlySet<string>> {
  const missing = new Map<string, { grammar: string; code: string }>();
  eachCodeBlock(doc, (node) => {
    const source = sourceOf(node);
    if (source && !cache.has(source.key) && !pending.has(source.key)) {
      missing.set(source.key, source);
    }
  });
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
  return new Set(missing.keys());
}

/** The plugin's key; a transaction carrying the keys `tokenizeMissing` added redecorates them. */
export const codeHighlightKey = new PluginKey<DecorationSet>("codeHighlight");

/** The decorations for one code block, or null while its tokens are not known yet. */
function blockDecorations(node: PmNode, pos: number): Decoration[] | null {
  const source = sourceOf(node);
  if (!source) return [];
  const ranges = cache.get(source.key);
  if (!ranges) return null;
  const start = pos + 1;
  return ranges.map((range) =>
    Decoration.inline(
      start + range.from,
      start + range.to,
      { class: `shj-syn-${range.type}` },
      { token: range.type },
    ),
  );
}

/** Decorations for every code block whose tokens are known. */
function decorateAll(doc: PmNode): DecorationSet {
  const decorations: Decoration[] = [];
  eachCodeBlock(doc, (node, pos) => decorations.push(...(blockDecorations(node, pos) ?? [])));
  return DecorationSet.create(doc, decorations);
}

/** The stretches of the new document each step of `tr` replaced or changed. */
function touchedRanges(tr: Transaction): [number, number][] {
  const ranges: [number, number][] = [];
  tr.steps.forEach((step, index) => {
    const later = tr.mapping.slice(index + 1);
    const touch = (from: number, to: number) => {
      ranges.push([later.map(from, -1), later.map(to, 1)]);
    };
    step.getMap().forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      touch(newStart, newEnd);
    });
    // Changing a node's attributes (the language) maps no positions.
    if (step instanceof AttrStep) touch(step.pos, step.pos + 1);
  });
  return ranges;
}

/** Code blocks overlapping the given stretches, by position. */
function blocksIn(doc: PmNode, ranges: readonly [number, number][]): Map<number, PmNode> {
  const blocks = new Map<number, PmNode>();
  const size = doc.content.size;
  for (const [from, to] of ranges) {
    doc.nodesBetween(Math.min(from, size), Math.min(to, size), (node, pos) => {
      if (node.type.name !== "codeBlock") return true;
      blocks.set(pos, node);
      return false;
    });
  }
  return blocks;
}

/**
 * Only the code blocks an edit touched (or whose tokens just arrived) are redecorated; the rest
 * keep their decorations, moved along with the edit. A block still being tokenized keeps its
 * previous decorations too, so its colors do not flicker while typing.
 */
function nextDecorations(tr: Transaction, set: DecorationSet): DecorationSet {
  const ready = tr.getMeta(codeHighlightKey) as ReadonlySet<string> | undefined;
  if (!tr.docChanged && !ready) return set;
  const doc = tr.doc;
  const blocks = tr.docChanged ? blocksIn(doc, touchedRanges(tr)) : new Map<number, PmNode>();
  if (ready) {
    eachCodeBlock(doc, (node, pos) => {
      const source = sourceOf(node);
      if (source && ready.has(source.key)) blocks.set(pos, node);
    });
  }
  let next = set.map(tr.mapping, doc);
  for (const [pos, node] of blocks) {
    const fresh = blockDecorations(node, pos);
    if (!fresh) continue;
    const start = pos + 1;
    const end = start + node.content.size;
    const stale = next.find(start, end).filter((d) => d.from >= start && d.to <= end);
    next = next.remove(stale).add(doc, fresh);
  }
  return next;
}

/** The highlighting plugin: decorations in its state, tokenizing in its view. */
export function codeHighlightPlugin(): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: codeHighlightKey,
    state: {
      init: (_, state) => decorateAll(state.doc),
      apply: (tr, set) => nextDecorations(tr, set),
    },
    props: { decorations: (state) => codeHighlightKey.getState(state) },
    view: (view) => {
      let destroyed = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const pending = new Set<string>();

      async function highlight() {
        const ready = await tokenizeMissing(view.state.doc, pending);
        if (destroyed || ready.size === 0) return;
        view.dispatch(
          view.state.tr.setMeta(codeHighlightKey, ready).setMeta("addToHistory", false),
        );
      }
      const schedule = () => {
        clearTimeout(timer);
        timer = setTimeout(() => void highlight(), TOKENIZE_DELAY_MS);
      };

      schedule();
      return {
        update: (current, previous) => {
          // Identity, not `eq`: comparing the content walks every block of a long post per key.
          if (current.state.doc !== previous.doc) schedule();
        },
        destroy: () => {
          destroyed = true;
          clearTimeout(timer);
        },
      };
    },
  });
}

export const CodeHighlight = Extension.create({
  name: "codeHighlight",
  addProseMirrorPlugins() {
    return [codeHighlightPlugin()];
  },
});
