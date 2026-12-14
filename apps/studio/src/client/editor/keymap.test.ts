import { describe, expect, test } from "bun:test";
import type { DocNode } from "@blog/document/types";
import { liftListItem } from "prosemirror-schema-list";
import { type Command, EditorState, TextSelection } from "prosemirror-state";
import { backwardAcrossChunks, fromDoc, toDoc } from "./chunks";
import { joinBack } from "./keymap";
import { nodeTypes } from "./schema";

const p = (text?: string): DocNode => ({
  type: "paragraph",
  ...(text ? { content: [{ type: "text", text }] } : {}),
});
const ordered = (...items: string[]): DocNode => ({
  type: "orderedList",
  attrs: { start: 1 },
  content: items.map((text) => ({ type: "listItem", content: [p(text || undefined)] })),
});

/** A state with the cursor at the start of the `index`-th textblock of the document. */
function at(blocks: DocNode[], index: number): EditorState {
  const state = EditorState.create({ doc: fromDoc({ type: "doc", content: blocks }) });
  const starts: number[] = [];
  state.doc.descendants((node, pos) => {
    if (node.isTextblock) starts.push(pos + 1);
  });
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, starts[index] ?? 0)));
}

function run(state: EditorState, command: Command): EditorState {
  let next = state;
  command(state, (tr) => {
    next = state.apply(tr);
  });
  return next;
}

describe("Backspace after a list", () => {
  test("an empty paragraph after a list goes, instead of becoming a numbered item again", () => {
    // Backspace in the empty last item takes it out of the list; the next Backspace removes it.
    const lifted = run(at([ordered("a", "b", "")], 2), liftListItem(nodeTypes.listItem));
    expect(toDoc(lifted.doc).content).toEqual([ordered("a", "b"), p()]);
    const after = run(lifted, joinBack);
    expect(toDoc(after.doc).content).toEqual([ordered("a", "b")]);
    expect(after.selection.$from.parent.textContent).toBe("b");
    expect(after.selection.$from.parentOffset).toBe(1);
  });

  test("a paragraph's text joins the end of the last item", () => {
    const after = run(at([ordered("a", "b"), p("c")], 2), joinBack);
    expect(toDoc(after.doc).content).toEqual([ordered("a", "bc")]);
  });

  test("the same holds when the paragraph starts the next chunk", () => {
    const filler = Array.from({ length: 15 }, (_, i) => p(`f${i}`));
    // The list ends the first chunk (16 blocks); the empty paragraph starts the second.
    const state = at([...filler, ordered("a"), p(), p("x"), p("y"), p("z")], 16);
    expect(state.selection.$from.index(0)).toBe(1);
    const after = run(state, backwardAcrossChunks(joinBack));
    expect(toDoc(after.doc).content?.slice(15)).toEqual([ordered("a"), p("x"), p("y"), p("z")]);
  });

  test("after a table, ProseMirror's own join still applies", () => {
    const table: DocNode = {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [{ type: "tableCell", attrs: { colspan: 1, rowspan: 1 }, content: [p("x")] }],
        },
      ],
    };
    const after = run(at([table, p("c")], 1), joinBack);
    // Not joined into the cell.
    expect(JSON.stringify(toDoc(after.doc))).not.toContain('"xc"');
  });
});
