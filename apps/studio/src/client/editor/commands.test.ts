import { describe, expect, test } from "bun:test";
import type { DocNode } from "@blog/document/types";
import { type Command, EditorState, TextSelection } from "prosemirror-state";
import { fromDoc, toDoc } from "./chunks";
import {
  insertTable,
  setTextColor,
  toggleBulletList,
  toggleCallout,
  toggleTaskList,
  toHeading,
} from "./commands";

function stateWith(blocks: DocNode[], cursor = 3): EditorState {
  const state = EditorState.create({ doc: fromDoc({ type: "doc", content: blocks }) });
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, cursor)));
}

function apply(state: EditorState, command: Command): EditorState {
  let next = state;
  expect(command(state, (tr) => (next = state.apply(tr)))).toBe(true);
  return next;
}

const paragraph = (text: string): DocNode => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

describe("block commands", () => {
  test("a list wraps the paragraph, and the same list again unwraps it", () => {
    const wrapped = apply(stateWith([paragraph("one")]), toggleBulletList);
    expect(toDoc(wrapped.doc).content?.[0]?.type).toBe("bulletList");
    const unwrapped = apply(wrapped, toggleBulletList);
    expect(toDoc(unwrapped.doc).content).toEqual([paragraph("one")]);
  });

  test("another list type converts the list and its items", () => {
    const bullet = apply(stateWith([paragraph("one")]), toggleBulletList);
    const task = apply(bullet, toggleTaskList);
    const list = toDoc(task.doc).content?.[0];
    expect(list?.type).toBe("taskList");
    expect(list?.content?.[0]?.type).toBe("taskItem");
    expect(list?.content?.[0]?.attrs?.checked).toBe(false);
  });

  test("a heading takes the paragraph out of its list first", () => {
    const bullet = apply(stateWith([paragraph("title")]), toggleBulletList);
    const heading = apply(bullet, toHeading(2));
    expect(toDoc(heading.doc).content).toEqual([
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "title" }] },
    ]);
  });

  test("a callout wraps the block and toggles back off", () => {
    const callout = apply(stateWith([paragraph("tip")]), toggleCallout);
    expect(toDoc(callout.doc).content?.[0]?.type).toBe("callout");
    expect(toDoc(apply(callout, toggleCallout).doc).content).toEqual([paragraph("tip")]);
  });

  test("a table replaces an empty paragraph and puts the cursor in its first cell", () => {
    const state = stateWith([{ type: "paragraph" }], 2);
    const next = apply(state, insertTable);
    const blocks = toDoc(next.doc).content ?? [];
    expect(blocks[0]?.type).toBe("table");
    expect(blocks[0]?.content).toHaveLength(3);
    expect(next.selection.$from.node(-1).type.name).toBe("tableHeader");
  });

  test("a text color replaces the selection's previous one", () => {
    const state = EditorState.create({
      doc: fromDoc({ type: "doc", content: [paragraph("color")] }),
    });
    const selected = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 2, 7)));
    const red = apply(selected, setTextColor("red"));
    const blue = apply(red, setTextColor("blue"));
    const text = toDoc(blue.doc).content?.[0]?.content?.[0];
    expect(text?.marks).toEqual([{ type: "textColor", attrs: { color: "blue" } }]);
  });
});
