/**
 * Chunks: in the editor, the document's top-level blocks are grouped into `chunk` nodes
 * (`doc > chunk+ > block+`), so the browser lays out and checks a few dozen elements per change
 * instead of every block of a long post (`content-visibility` sits on the chunks, see
 * `content.css`). Chunks never leave the editor: `fromDoc` groups a stored document, `toDoc`
 * flattens it again, and copied slices are flattened too.
 */
import type { Doc, DocNode } from "@blog/document/types";
import { Fragment, type Node as PmNode, Slice } from "prosemirror-model";
import {
  type Command,
  type EditorState,
  Plugin,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { StepMap } from "prosemirror-transform";
import { schema } from "./schema";

/** Blocks per chunk when a document is loaded. */
export const CHUNK_SIZE = 16;
/** A chunk with more blocks than this is split in two. */
export const CHUNK_MAX = 32;
/** A chunk with fewer blocks than this joins a neighbour (when the two fit in one). */
export const CHUNK_MIN = 4;

const chunkType = schema.nodes.chunk;

function chunked(blocks: readonly PmNode[], size: number): PmNode[] {
  const chunks: PmNode[] = [];
  for (let i = 0; i < blocks.length; i += size) {
    chunks.push(chunkType.create(null, blocks.slice(i, i + size)));
  }
  return chunks;
}

/** The editor's document for a stored one: its blocks grouped into chunks. */
export function fromDoc(doc: Doc): PmNode {
  const stored = schema.nodeFromJSON({
    type: "doc",
    content: [{ type: "chunk", content: doc.content ?? [] }],
  });
  const blocks: PmNode[] = [];
  stored.firstChild?.forEach((block) => {
    blocks.push(block);
  });
  if (blocks.length === 0) blocks.push(schema.nodes.paragraph.create());
  const chunks = chunked(blocks, CHUNK_SIZE);
  // A short last chunk goes into the one before it.
  const last = chunks.at(-1);
  const before = chunks.at(-2);
  if (last && before && last.childCount < CHUNK_MIN) {
    chunks.splice(-2, 2, chunkType.create(null, before.content.append(last.content)));
  }
  return schema.nodes.doc.create(null, chunks);
}

/** The stored document for the editor's: the chunks' blocks, in order. */
export function toDoc(doc: PmNode): Doc {
  const content: DocNode[] = [];
  doc.forEach((chunk) => {
    chunk.forEach((block) => {
      content.push(block.toJSON() as DocNode);
    });
  });
  return { type: "doc", content };
}

/** The first fix the chunks of `doc` need: a position to split or to join at. */
function nextFix(doc: PmNode): { split: number } | { join: number } | null {
  const chunks: { node: PmNode; pos: number }[] = [];
  doc.forEach((node, pos) => {
    chunks.push({ node, pos });
  });
  for (const [i, { node, pos }] of chunks.entries()) {
    if (node.childCount > CHUNK_MAX) {
      let offset = pos + 1;
      const half = Math.floor(node.childCount / 2);
      for (let j = 0; j < half; j++) offset += node.child(j).nodeSize;
      return { split: offset };
    }
    if (node.childCount >= CHUNK_MIN) continue;
    const before = chunks[i - 1];
    const after = chunks[i + 1];
    if (before && before.node.childCount + node.childCount <= CHUNK_MAX) return { join: pos };
    if (after && after.node.childCount + node.childCount <= CHUNK_MAX) return { join: after.pos };
  }
  return null;
}

/** Limits the fixes one change can trigger; one edit needs one or two. */
const MAX_FIXES = 1000;

/**
 * The steps that keep chunk sizes between `CHUNK_MIN` and `CHUNK_MAX`: an oversized chunk is
 * split in the middle, a small one joins a neighbour it fits with. Null when nothing needs doing.
 */
export function rebalance(state: EditorState): Transaction | null {
  const tr = state.tr;
  for (let i = 0; i < MAX_FIXES; i++) {
    const fix = nextFix(tr.doc);
    if (!fix) break;
    if ("split" in fix) tr.split(fix.split);
    else tr.join(fix.join);
  }
  return tr.docChanged ? tr : null;
}

/** Keeps chunks balanced after every change; the steps join the change's undo event. */
export function chunksPlugin(): Plugin {
  return new Plugin({
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tr) => tr.docChanged)) return null;
      return rebalance(state);
    },
  });
}

/**
 * Backspace at the start of a chunk's first block (or Delete at the end of its last) would join
 * the two chunks and stop there; this joins them first and then does what the key does inside a
 * single chunk, in one step.
 */
function acrossChunks(join: Command, atEdge: (state: EditorState) => number | null): Command {
  return (state, dispatch) => {
    const boundary = atEdge(state);
    if (boundary === null) return false;
    const tr = state.tr.join(boundary);
    const joined = state.apply(tr);
    let result: Transaction | null = null;
    join(joined, (inner) => {
      result = inner;
    });
    const inner = result as Transaction | null;
    if (!inner) return false;
    if (dispatch) {
      for (const step of inner.steps) tr.step(step);
      // The same positions, resolved in `tr`'s document (equal to the inner one, not the same object).
      tr.setSelection(inner.selection.map(tr.doc, StepMap.empty));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/** The position between this chunk and the previous one, when the cursor starts the chunk. */
function chunkStartBoundary(state: EditorState): number | null {
  const $cursor = state.selection instanceof TextSelection ? state.selection.$cursor : null;
  if (!$cursor || $cursor.parentOffset > 0) return null;
  // The cursor must be at the very start of the chunk: every ancestor below it is a first child.
  for (let depth = $cursor.depth; depth > 1; depth--) {
    if ($cursor.index(depth - 1) > 0) return null;
  }
  if ($cursor.index(0) === 0) return null;
  return $cursor.before(1);
}

/** The position between this chunk and the next one, when the cursor ends the chunk. */
function chunkEndBoundary(state: EditorState): number | null {
  const $cursor = state.selection instanceof TextSelection ? state.selection.$cursor : null;
  if (!$cursor || $cursor.parentOffset < $cursor.parent.content.size) return null;
  for (let depth = $cursor.depth; depth > 1; depth--) {
    if ($cursor.index(depth - 1) < $cursor.node(depth - 1).childCount - 1) return null;
  }
  if ($cursor.index(0) >= state.doc.childCount - 1) return null;
  return $cursor.after(1);
}

/** Runs a backward join (Backspace) as if the chunk the cursor starts were joined to the one before. */
export const backwardAcrossChunks = (join: Command): Command =>
  acrossChunks(join, chunkStartBoundary);
/** Runs a forward join (Delete) as if the chunk the cursor ends were joined to the next one. */
export const forwardAcrossChunks = (join: Command): Command => acrossChunks(join, chunkEndBoundary);

/** A slice without chunks: their blocks, with the open depth they had inside them. */
export function unwrapChunks(slice: Slice): Slice {
  let hasChunk = false;
  slice.content.forEach((node) => {
    if (node.type === chunkType) hasChunk = true;
  });
  if (!hasChunk) return slice;
  const blocks: PmNode[] = [];
  slice.content.forEach((node) => {
    if (node.type === chunkType)
      node.forEach((block) => {
        blocks.push(block);
      });
    else blocks.push(node);
  });
  const first = slice.content.firstChild?.type === chunkType;
  const last = slice.content.lastChild?.type === chunkType;
  return new Slice(
    Fragment.fromArray(blocks),
    first ? Math.max(0, slice.openStart - 1) : slice.openStart,
    last ? Math.max(0, slice.openEnd - 1) : slice.openEnd,
  );
}
