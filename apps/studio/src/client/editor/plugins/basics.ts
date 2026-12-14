/** Small plugins: the placeholder text and a paragraph always at the end. */
import { Plugin } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import { nodeTypes } from "../schema";

/**
 * Shows `text` in the empty top-level textblock the cursor is in ("标题" in an empty heading), and
 * in the first block of an empty document. Not inside tables, lists or callouts: the hint is long,
 * and in a narrow cell it overflows onto the next cells (and takes their clicks).
 */
export function placeholderPlugin(text: string): Plugin {
  return new Plugin({
    props: {
      decorations(state) {
        const { $from, empty } = state.selection;
        const docEmpty =
          state.doc.childCount === 1 &&
          state.doc.firstChild?.childCount === 1 &&
          state.doc.firstChild.firstChild?.type === nodeTypes.paragraph &&
          state.doc.firstChild.firstChild.content.size === 0;
        const parent = $from.parent;
        const at = docEmpty
          ? 1
          : empty && parent.isTextblock && parent.content.size === 0 && $from.depth === 2
            ? $from.before()
            : null;
        if (at === null) return null;
        const node = state.doc.nodeAt(at);
        if (!node || node.type.spec.code) return null;
        const label = node.type === nodeTypes.heading ? "标题" : text;
        return DecorationSet.create(state.doc, [
          Decoration.node(at, at + node.nodeSize, { class: "is-empty", "data-placeholder": label }),
        ]);
      },
    },
  });
}

/** Keeps a paragraph at the end of the document, so there is always somewhere to type below. */
export function trailingParagraphPlugin(): Plugin {
  return new Plugin({
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tr) => tr.docChanged)) return null;
      const lastChunk = state.doc.lastChild;
      if (lastChunk?.lastChild?.type === nodeTypes.paragraph) return null;
      return state.tr.insert(state.doc.content.size - 1, nodeTypes.paragraph.create());
    },
  });
}
