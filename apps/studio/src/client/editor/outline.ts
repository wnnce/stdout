/**
 * The headings of a document, for the outline beside the editor. The same headings as the site's
 * table of contents: every non-empty one, at any depth (callouts and quotes included).
 */
import type { Node as PmNode } from "prosemirror-model";

export interface OutlineHeading {
  readonly level: number;
  readonly text: string;
}

export interface PlacedHeading extends OutlineHeading {
  /** The heading node's position in the document. */
  readonly pos: number;
}

/** Visits only the blocks that can hold headings, so a long document stays cheap. */
export function collectHeadings(doc: PmNode): PlacedHeading[] {
  const headings: PlacedHeading[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const text = node.textContent.trim();
      if (text) headings.push({ level: Number(node.attrs.level) || 2, text, pos });
      return false;
    }
    return !node.isTextblock && !node.isAtom;
  });
  return headings;
}

export function sameOutline(a: readonly OutlineHeading[], b: readonly OutlineHeading[]): boolean {
  return (
    a.length === b.length &&
    a.every((heading, i) => heading.level === b[i]?.level && heading.text === b[i]?.text)
  );
}

export interface ReadingPosition {
  /** The last heading whose top has passed the reading line; -1 before the first. */
  readonly index: number;
  /** How far the line has moved from that heading toward the next one, from 0 to 1. */
  readonly fraction: number;
}

/** Where the reader is, from the headings' tops on screen (in order) and the reading line. */
export function readingPosition(tops: readonly number[], line: number): ReadingPosition {
  let index = -1;
  for (const [i, top] of tops.entries()) {
    if (top > line) break;
    index = i;
  }
  const from = tops[index];
  const to = tops[index + 1];
  if (from === undefined || to === undefined || !Number.isFinite(to) || to <= from) {
    return { index, fraction: 0 };
  }
  return { index, fraction: Math.min(1, Math.max(0, (line - from) / (to - from))) };
}
