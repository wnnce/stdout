import { describe, expect, test } from "bun:test";
import type { DocNode } from "@blog/document/types";
import { EditorState } from "prosemirror-state";
import { fromDoc, toDoc } from "./chunks";
import { schema } from "./schema";
import { docJson, isEmptyDoc } from "./serialize";

const paragraph = (text: string): DocNode => ({
  type: "paragraph",
  content: [{ type: "text", text, marks: [{ type: "bold" }] }],
});

const blocks: DocNode[] = [
  { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: '标题 "quoted"' }] },
  ...Array.from({ length: 40 }, (_, i) => paragraph(`p${i}`)),
  { type: "blockMath", attrs: { latex: "\\frac{a}{b}" } },
];

describe("serializing the editor's document", () => {
  test("gives exactly the stored document's JSON", () => {
    const doc = fromDoc({ type: "doc", content: blocks });
    expect(docJson(doc)).toBe(JSON.stringify(toDoc(doc)));
    expect(JSON.parse(docJson(doc))).toEqual({ type: "doc", content: blocks });
  });

  test("after an edit, only the changed block is serialized again", () => {
    const state = EditorState.create({ doc: fromDoc({ type: "doc", content: blocks }) });
    docJson(state.doc);
    const serialized: PmNodeLike[] = [];
    const next = state.apply(state.tr.insertText("!", 3)).doc;
    // Spy on the blocks' own serialization: unchanged blocks come from the cache.
    next.forEach((chunk) => {
      chunk.forEach((block) => {
        const toJSON = block.toJSON.bind(block);
        block.toJSON = () => {
          serialized.push(block);
          return toJSON();
        };
      });
    });
    const text = docJson(next);
    expect(serialized).toHaveLength(1);
    expect(text).toBe(JSON.stringify(toDoc(next)));
  });

  test("an empty document is one without text or anything else to keep", () => {
    const of = (content: DocNode[]) => fromDoc({ type: "doc", content });
    expect(isEmptyDoc(of([]))).toBe(true);
    expect(isEmptyDoc(of([{ type: "paragraph", content: [{ type: "text", text: "  " }] }]))).toBe(
      true,
    );
    expect(isEmptyDoc(of([{ type: "paragraph", content: [{ type: "hardBreak" }] }]))).toBe(true);
    expect(isEmptyDoc(of([paragraph("x")]))).toBe(false);
    expect(isEmptyDoc(of([{ type: "image", attrs: { src: "/a.png" } }]))).toBe(false);
    expect(isEmptyDoc(of([{ type: "blockMath", attrs: { latex: "x" } }]))).toBe(false);
    expect(schema.nodes.hardBreak.isLeaf).toBe(true);
  });
});

type PmNodeLike = { toJSON(): unknown };
