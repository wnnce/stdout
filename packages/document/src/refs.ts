import type { DocNode } from "./types";

/** The node type of a reference to another post: `{ type: "postRef", attrs: { id } }`. */
export const POST_REF = "postRef";

/** Ids of the posts a document references, each once, in the order they first appear. */
export function postRefs(doc: DocNode): string[] {
  const ids = new Set<string>();
  const walk = (node: DocNode) => {
    if (node.type === POST_REF) {
      const id = node.attrs?.id;
      if (typeof id === "string" && id) ids.add(id);
    }
    for (const child of node.content ?? []) walk(child);
  };
  walk(doc);
  return [...ids];
}
