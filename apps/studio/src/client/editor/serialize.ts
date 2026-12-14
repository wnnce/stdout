/**
 * The editor's document as the JSON text the API stores, built from a cache of each top-level
 * block's text. ProseMirror nodes are immutable and shared between versions of a document (and
 * between chunk layouts), so saving after an edit serializes only the blocks that changed.
 */
import type { Node as PmNode } from "prosemirror-model";

const blockText = new WeakMap<PmNode, string>();

function textOf(block: PmNode): string {
  let text = blockText.get(block);
  if (text === undefined) {
    text = JSON.stringify(block.toJSON());
    blockText.set(block, text);
  }
  return text;
}

/** `JSON.stringify(toDoc(doc))`, reusing the text of every block that did not change. */
export function docJson(doc: PmNode): string {
  const blocks: string[] = [];
  doc.forEach((chunk) => {
    chunk.forEach((block) => {
      blocks.push(textOf(block));
    });
  });
  return `{"type":"doc","content":[${blocks.join(",")}]}`;
}

/** Whether the document holds nothing to keep: no text, no image, formula or other leaf. */
export function isEmptyDoc(doc: PmNode): boolean {
  let empty = true;
  doc.descendants((node) => {
    if (!empty) return false;
    if (node.isText ? node.text?.trim() : node.isLeaf && node.type.name !== "hardBreak") {
      empty = false;
    }
    return empty;
  });
  return empty;
}
