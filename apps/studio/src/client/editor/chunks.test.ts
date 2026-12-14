import { joinBackward, joinForward } from "prosemirror-commands";
import { describe, expect, test } from "bun:test";
import type { Doc, DocNode } from "@blog/document/types";
import { Slice } from "prosemirror-model";
import { EditorState, TextSelection, type Transaction } from "prosemirror-state";
import {
  CHUNK_MAX,
  CHUNK_MIN,
  CHUNK_SIZE,
  chunksPlugin,
  fromDoc,
  backwardAcrossChunks,
  forwardAcrossChunks,
  rebalance,
  toDoc,
  unwrapChunks,
} from "./chunks";
import { schema } from "./schema";

function paragraphs(count: number, prefix = "p"): DocNode[] {
  return Array.from({ length: count }, (_, i) => ({
    type: "paragraph",
    content: [{ type: "text", text: `${prefix}${i}` }],
  }));
}

function stored(blocks: DocNode[]): Doc {
  return { type: "doc", content: blocks };
}

function sizes(state: EditorState): number[] {
  const result: number[] = [];
  state.doc.forEach((chunk) => {
    result.push(chunk.childCount);
  });
  return result;
}

function stateOf(blocks: DocNode[]): EditorState {
  return EditorState.create({ doc: fromDoc(stored(blocks)), plugins: [chunksPlugin()] });
}

/** Runs a command and returns the state after it (with appended transactions applied). */
function run(
  state: EditorState,
  command: (s: EditorState, d: (tr: Transaction) => void) => boolean,
) {
  let next = state;
  const applied = command(state, (tr) => {
    next = state.apply(tr);
  });
  return { applied, state: next };
}

/** The position at the start of the text of paragraph `index` of chunk `chunk`. */
function startOf(state: EditorState, chunk: number, index: number): number {
  let pos = 0;
  for (let c = 0; c < chunk; c++) pos += state.doc.child(c).nodeSize;
  pos += 1;
  const node = state.doc.child(chunk);
  for (let i = 0; i < index; i++) pos += node.child(i).nodeSize;
  return pos + 1;
}

describe("chunks", () => {
  test("a stored document is grouped on load and flattened back unchanged", () => {
    const blocks = paragraphs(CHUNK_SIZE * 2 + 10);
    const state = stateOf(blocks);
    expect(sizes(state)).toEqual([CHUNK_SIZE, CHUNK_SIZE, 10]);
    expect(toDoc(state.doc)).toEqual(stored(blocks));
  });

  test("a short last chunk goes into the one before it on load", () => {
    const state = stateOf(paragraphs(CHUNK_SIZE + CHUNK_MIN - 1));
    expect(sizes(state)).toEqual([CHUNK_SIZE + CHUNK_MIN - 1]);
  });

  test("an empty document gets one empty paragraph", () => {
    const state = stateOf([]);
    expect(toDoc(state.doc)).toEqual(stored([{ type: "paragraph" }]));
  });

  test("an oversized chunk is split and a small one joins its neighbour", () => {
    const big = schema.nodes.chunk.create(
      null,
      paragraphs(CHUNK_MAX + 2).map((p) => schema.nodeFromJSON(p)),
    );
    const small = schema.nodes.chunk.create(
      null,
      paragraphs(2, "s").map((p) => schema.nodeFromJSON(p)),
    );
    const state = EditorState.create({ doc: schema.nodes.doc.create(null, [big, small]) });
    const tr = rebalance(state);
    expect(tr).not.toBeNull();
    const next = state.apply(tr as Transaction);
    for (const size of sizes(next)) {
      expect(size).toBeLessThanOrEqual(CHUNK_MAX);
      expect(size).toBeGreaterThanOrEqual(CHUNK_MIN);
    }
    expect(toDoc(next.doc)).toEqual(toDoc(state.doc));
  });

  test("balanced chunks need no change", () => {
    expect(rebalance(stateOf(paragraphs(CHUNK_SIZE * 3)))).toBeNull();
  });

  test("Backspace at the start of a chunk joins the paragraph to the previous chunk's last", () => {
    const state = stateOf(paragraphs(CHUNK_SIZE * 2));
    const at = startOf(state, 1, 0);
    const before = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
    const { applied, state: after } = run(before, backwardAcrossChunks(joinBackward));
    expect(applied).toBe(true);
    const texts = toDoc(after.doc).content?.map((p) => p.content?.[0]?.text);
    expect(texts?.length).toBe(CHUNK_SIZE * 2 - 1);
    expect(texts?.[CHUNK_SIZE - 1]).toBe(`p${CHUNK_SIZE - 1}p${CHUNK_SIZE}`);
    // The cursor sits where the two texts meet.
    expect(after.selection.$from.parent.textContent).toBe(`p${CHUNK_SIZE - 1}p${CHUNK_SIZE}`);
    expect(after.selection.$from.parentOffset).toBe(`p${CHUNK_SIZE - 1}`.length);
  });

  test("Backspace elsewhere is left to the usual commands", () => {
    const state = stateOf(paragraphs(CHUNK_SIZE * 2));
    const at = startOf(state, 1, 1);
    const before = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
    expect(run(before, backwardAcrossChunks(joinBackward)).applied).toBe(false);
  });

  test("Delete at the end of a chunk joins the next chunk's first paragraph", () => {
    const state = stateOf(paragraphs(CHUNK_SIZE * 2));
    const end = startOf(state, 0, CHUNK_SIZE - 1) + `p${CHUNK_SIZE - 1}`.length;
    const before = state.apply(state.tr.setSelection(TextSelection.create(state.doc, end)));
    const { applied, state: after } = run(before, forwardAcrossChunks(joinForward));
    expect(applied).toBe(true);
    expect(toDoc(after.doc).content?.[CHUNK_SIZE - 1]?.content?.[0]?.text).toBe(
      `p${CHUNK_SIZE - 1}p${CHUNK_SIZE}`,
    );
  });

  test("a slice across chunks is copied without them", () => {
    const state = stateOf(paragraphs(CHUNK_SIZE * 2));
    const slice = state.doc.slice(startOf(state, 0, CHUNK_SIZE - 2), startOf(state, 1, 1) + 1);
    const flat = unwrapChunks(slice);
    const types: string[] = [];
    flat.content.forEach((node) => {
      types.push(node.type.name);
    });
    expect(types).toEqual(["paragraph", "paragraph", "paragraph", "paragraph"]);
    expect(flat.openStart).toBe(1);
    expect(flat.openEnd).toBe(1);
  });

  test("a slice inside one chunk is left alone", () => {
    const slice = new Slice(schema.nodes.paragraph.create(null, schema.text("x")).content, 0, 0);
    expect(unwrapChunks(slice)).toBe(slice);
  });
});
