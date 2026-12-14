/**
 * A rich-text document as stored in the database: Tiptap / ProseMirror JSON. The node and mark
 * types allowed inside are defined by the extensions in `src/document/`.
 */
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

export interface Doc extends DocNode {
  type: "doc";
}

export const EMPTY_DOC: Doc = { type: "doc", content: [{ type: "paragraph" }] };

/** One heading in a document's table of contents. */
export interface TocEntry {
  id: string;
  level: number;
  text: string;
}
