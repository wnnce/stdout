import { describe, expect, test } from "bun:test";
import { EditorState, TextSelection } from "prosemirror-state";
import { fromDoc, toDoc } from "../chunks";
import { insertBlockMath, insertInlineMath } from "../commands";
import { typeset } from "./math";

describe("formulas", () => {
  test("valid LaTeX is typeset without a complaint", () => {
    const { html, error } = typeset("\\frac{a}{b}", true);
    expect(html).toContain('class="katex-display"');
    expect(error).toBeNull();
  });

  test("wrong LaTeX still shows what KaTeX could make of it, and why it is wrong", () => {
    const { html, error } = typeset("\\frac{a", false);
    expect(html).toContain("katex");
    expect(error).toContain("expected '}'");
  });

  test("an empty formula has nothing to show", () => {
    expect(typeset("  ", true)).toEqual({ html: "", error: null });
  });

  test("the slash menu inserts empty formulas, to be written in their editor", () => {
    const start = EditorState.create({
      doc: fromDoc({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "ab" }] }],
      }),
    });
    const state = start.apply(start.tr.setSelection(TextSelection.create(start.doc, 3)));
    let inline = state;
    insertInlineMath(state, (tr) => {
      inline = state.apply(tr);
    });
    expect(toDoc(inline.doc).content?.[0]?.content).toEqual([
      { type: "text", text: "a" },
      { type: "inlineMath", attrs: { latex: "" } },
      { type: "text", text: "b" },
    ]);
    let block = state;
    insertBlockMath(state, (tr) => {
      block = state.apply(tr);
    });
    expect(toDoc(block.doc).content?.[1]).toEqual({ type: "blockMath", attrs: { latex: "" } });
  });
});
