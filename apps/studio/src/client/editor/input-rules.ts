/** Markdown-style shortcuts typed into the editor. None apply inside code. */
import { isCodeLanguage } from "@blog/document/constants";
import {
  InputRule,
  inputRules,
  textblockTypeInputRule,
  wrappingInputRule,
} from "prosemirror-inputrules";
import type { MarkType, NodeType } from "prosemirror-model";
import type { Plugin } from "prosemirror-state";
import { findWrapping } from "prosemirror-transform";
import { markTypes, nodeTypes, schema } from "./schema";

/** Short names typed after ``` for the languages the picker offers. */
const LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  ts: "typescript",
  js: "javascript",
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  yml: "yaml",
  md: "markdown",
  rs: "rust",
  kt: "kotlin",
  "c++": "cpp",
  text: "plaintext",
  txt: "plaintext",
};

function codeLanguage(typed: string | undefined): string | null {
  const name = typed ? (LANGUAGE_ALIASES[typed] ?? typed) : "";
  return isCodeLanguage(name) ? name : null;
}

/** `[ ] ` or `[x] ` starts a task list (checked for `x`). */
function taskListRule(): InputRule {
  return new InputRule(/^\s*\[([ xX]?)\]\s$/, (state, match, start, end) => {
    const tr = state.tr.delete(start, end);
    const range = tr.doc.resolve(start).blockRange();
    const wrapping = range && findWrapping(range, nodeTypes.taskList);
    if (!range || !wrapping) return null;
    const checked = match[1]?.toLowerCase() === "x";
    const inner = wrapping[1];
    if (inner) wrapping[1] = { type: inner.type, attrs: { checked } };
    return tr.wrap(range, wrapping);
  });
}

/** `---` in an empty paragraph becomes a divider, with a new paragraph after it. */
function ruleRule(): InputRule {
  return new InputRule(/^(?:---|___|\*\*\*)$/, (state, _match, start, end) => {
    const $start = state.doc.resolve(start);
    if ($start.parent.type !== nodeTypes.paragraph || $start.depth !== 2) return null;
    const from = $start.before();
    const to = $start.after();
    if (end !== to - 1) return null;
    return state.tr.replaceWith(from, to, [
      nodeTypes.horizontalRule.create(),
      nodeTypes.paragraph.create(),
    ]);
  });
}

/** `$$latex$$` alone in a paragraph becomes a block formula. */
function blockMathRule(): InputRule {
  return new InputRule(/^\$\$([^$]+)\$\$$/, (state, match, start) => {
    const $start = state.doc.resolve(start);
    if ($start.parent.type !== nodeTypes.paragraph) return null;
    return state.tr.replaceWith(
      $start.before(),
      $start.after(),
      nodeTypes.blockMath.create({ latex: match[1]?.trim() ?? "" }),
    );
  });
}

/**
 * `$latex$` with no space just inside either dollar sign (Pandoc's rule): "$5 and $10" stays
 * text. Not after a backslash or another dollar sign.
 */
export const INLINE_MATH = /(?<![$\\])\$([^$\s](?:[^$]*[^$\s\\])?)\$$/;

/** `$latex$` becomes an inline formula. */
function inlineMathRule(): InputRule {
  return new InputRule(INLINE_MATH, (state, match, start, end) => {
    const latex = match[1]?.trim();
    if (!latex) return null;
    return state.tr.replaceWith(start, end, nodeTypes.inlineMath.create({ latex }));
  });
}

/**
 * Text between `open` and `close` delimiters gets `type`; `pattern` captures the text. The
 * delimiters go away and typing after it continues without the mark.
 */
function markRule(pattern: RegExp, type: MarkType): InputRule {
  return new InputRule(pattern, (state, match, start, end) => {
    const text = match[1];
    if (!text) return null;
    const marks = state.doc.resolve(start).marks();
    return state.tr
      .replaceWith(start, end, schema.text(text, type.create().addToSet(marks)))
      .removeStoredMark(type);
  });
}

/** A URL followed by a space becomes a link. */
function autolinkRule(): InputRule {
  return new InputRule(/(?:^|\s)(https?:\/\/[^\s]+[^\s.,;:!?)])\s$/, (state, match, start, end) => {
    const url = match[1];
    if (!url) return null;
    const from = start + match[0].indexOf(url);
    const to = from + url.length;
    if (state.doc.rangeHasMark(from, to, markTypes.link)) return null;
    return state.tr.addMark(from, to, markTypes.link.create({ href: url })).insertText(" ", end);
  });
}

function headingRule(type: NodeType): InputRule {
  return textblockTypeInputRule(/^(#{1,3})\s$/, type, (match) => ({ level: match[1]?.length }));
}

export function inputRulesPlugin(): Plugin {
  return inputRules({
    rules: [
      headingRule(nodeTypes.heading),
      wrappingInputRule(/^\s*>\s$/, nodeTypes.blockquote),
      taskListRule(),
      wrappingInputRule(/^\s*([-+*])\s$/, nodeTypes.bulletList),
      wrappingInputRule(
        /^(\d+)\.\s$/,
        nodeTypes.orderedList,
        (match) => ({ start: Number(match[1]) }),
        (match, node) => node.childCount + Number(node.attrs.start) === Number(match[1]),
      ),
      textblockTypeInputRule(/^```([a-z0-9+#-]*)\s$/, nodeTypes.codeBlock, (match) => ({
        language: codeLanguage(match[1]),
      })),
      ruleRule(),
      blockMathRule(),
      inlineMathRule(),
      markRule(/(?<!\*)\*\*([^*\s][^*]*)\*\*$/, markTypes.bold),
      markRule(/(?<![*\w])\*([^*\s][^*]*)\*$/, markTypes.italic),
      markRule(/(?<![_\w])_([^_\s][^_]*)_$/, markTypes.italic),
      markRule(/~~([^~\s][^~]*)~~$/, markTypes.strike),
      markRule(/`([^`\s][^`]*)`$/, markTypes.code),
      autolinkRule(),
    ],
  });
}
