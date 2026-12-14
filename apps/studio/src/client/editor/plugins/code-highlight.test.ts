import { describe, expect, spyOn, test } from "bun:test";
import { type Node as PmNode, Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { Decoration } from "prosemirror-view";
import {
  codeHighlightKey,
  codeHighlightPlugin,
  tokenizeMissing,
  tokenRanges,
} from "./code-highlight";

describe("code highlighting in the editor", () => {
  test("token ranges are offsets into the code, with speed-highlight's token types", async () => {
    const code = 'const answer = 42; // done\nlet s = "x";';
    const ranges = await tokenRanges(code, "js");
    const text = (type: string) =>
      ranges.filter((r) => r.type === type).map((r) => code.slice(r.from, r.to));
    expect(text("kwd")).toEqual(expect.arrayContaining(["const", "let"]));
    expect(text("num")).toEqual(["42"]);
    // A line comment runs to the end of its line, newline included.
    expect(text("cmnt")).toEqual(["// done\n"]);
    expect(text("str")).toEqual(['"x"']);
    // Ordered and never overlapping.
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i]?.from).toBeGreaterThanOrEqual(ranges[i - 1]?.to ?? 0);
    }
  });
});

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    codeBlock: {
      group: "block",
      content: "text*",
      marks: "",
      code: true,
      attrs: { language: { default: "plaintext" } },
    },
    text: {},
  },
});

function codeBlock(code: string, language = "javascript"): PmNode {
  return schema.node("codeBlock", { language }, schema.text(code));
}

const paragraph = (text: string) => schema.node("paragraph", null, schema.text(text));

/** A state whose code blocks have their tokens, as after the first pause. */
async function highlighted(...blocks: PmNode[]): Promise<EditorState> {
  const state = EditorState.create({
    doc: schema.node("doc", null, blocks),
    plugins: [codeHighlightPlugin()],
  });
  const ready = await tokenizeMissing(state.doc, new Set());
  return state.apply(state.tr.setMeta(codeHighlightKey, ready));
}

function decorations(state: EditorState): Decoration[] {
  return codeHighlightKey.getState(state)?.find() ?? [];
}

/** The text each decoration with the given token class covers. */
function covered(state: EditorState, type: string): string[] {
  return decorations(state)
    .filter((d) => d.spec.token === type)
    .map((d) => state.doc.textBetween(d.from, d.to));
}

describe("code highlight decorations", () => {
  test("tokens that arrive decorate the code blocks", async () => {
    const state = await highlighted(codeBlock("const unique1 = 1;"));
    expect(covered(state, "kwd")).toEqual(["const"]);
  });

  test("typing outside a code block does not rebuild its decorations", async () => {
    const state = await highlighted(codeBlock("const unique2 = 2;"), paragraph("after"));
    const inline = spyOn(Decoration, "inline");
    try {
      const next = state.apply(state.tr.insertText("!", state.doc.content.size - 1));
      expect(inline).not.toHaveBeenCalled();
      expect(covered(next, "kwd")).toEqual(["const"]);
    } finally {
      inline.mockRestore();
    }
  });

  test("an edit before a code block moves its decorations along", async () => {
    const state = await highlighted(paragraph("x"), codeBlock("const unique3 = 3;"));
    const next = state.apply(state.tr.insertText("longer text", 1));
    expect(covered(next, "kwd")).toEqual(["const"]);
    expect(covered(next, "num")).toEqual(["3"]);
  });

  test("an edited block keeps its old colors until its new tokens arrive", async () => {
    const state = await highlighted(codeBlock("const unique4 = 4;"));
    // Turn the number into a string: the old decorations still mark a number.
    const typed = state.apply(state.tr.insertText('"', 17).insertText('"', 19));
    expect(typed.doc.textContent).toBe('const unique4 = "4";');
    expect(covered(typed, "num")).toEqual(["4"]);
    expect(covered(typed, "str")).toEqual([]);
    const ready = await tokenizeMissing(typed.doc, new Set());
    const settled = typed.apply(typed.tr.setMeta(codeHighlightKey, ready));
    expect(covered(settled, "str")).toEqual(['"4"']);
    expect(covered(settled, "num")).toEqual([]);
  });

  test("switching a block to plain text removes its colors", async () => {
    const state = await highlighted(codeBlock("const unique5 = 5;"));
    const next = state.apply(state.tr.setNodeMarkup(0, undefined, { language: "plaintext" }));
    expect(decorations(next)).toEqual([]);
  });
});
