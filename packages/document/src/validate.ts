import type { Doc, DocNode } from "./types";

/** Upper bound for a stored document, as JSON. Images are URLs, so text alone stays far below. */
export const MAX_DOC_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 40;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNode(value: unknown, depth: number): value is DocNode {
  if (depth > MAX_DEPTH || !isPlainObject(value) || typeof value.type !== "string") return false;
  if (value.text !== undefined && typeof value.text !== "string") return false;
  if (value.attrs !== undefined && !isPlainObject(value.attrs)) return false;
  if (value.marks !== undefined) {
    if (!Array.isArray(value.marks)) return false;
    for (const mark of value.marks) {
      if (!isPlainObject(mark) || typeof mark.type !== "string") return false;
      if (mark.attrs !== undefined && !isPlainObject(mark.attrs)) return false;
    }
  }
  if (value.content !== undefined) {
    if (!Array.isArray(value.content)) return false;
    return value.content.every((child) => isNode(child, depth + 1));
  }
  return true;
}

/**
 * Checks the shape of a document received from the browser. What the nodes mean is the
 * renderer's job; this only guarantees it can walk the tree safely.
 */
export function isDoc(value: unknown): value is Doc {
  if (!isPlainObject(value) || value.type !== "doc" || !isNode(value, 0)) return false;
  return new TextEncoder().encode(JSON.stringify(value)).byteLength <= MAX_DOC_BYTES;
}
