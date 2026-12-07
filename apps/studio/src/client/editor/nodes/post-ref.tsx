import { mergeAttributes, Node } from "@tiptap/core";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { useEffect, useState } from "react";
import type { ResolvedReference } from "@/api/types";
import { cn } from "@/lib/cn";
import { resolveReference } from "@/lib/references";

function PostRefView({ node, selected }: NodeViewProps) {
  const id = String(node.attrs.id ?? "");
  const [reference, setReference] = useState<ResolvedReference | null>(null);
  useEffect(() => {
    let current = true;
    void resolveReference(id).then((resolved) => {
      if (current) setReference(resolved);
    });
    return () => {
      current = false;
    };
  }, [id]);

  const missing = reference !== null && reference.title === null;
  return (
    <NodeViewWrapper
      as="span"
      data-post-ref={id}
      title={missing ? `文章 ${id} 未发布或不存在，发布时会被拒绝` : undefined}
      className={cn(
        "post-ref",
        missing && "post-ref-missing",
        selected && "rounded-sm ring-2 ring-focus ring-offset-1 ring-offset-canvas",
      )}
    >
      {reference === null ? "…" : (reference.title ?? "文章不可用")}
    </NodeViewWrapper>
  );
}

/**
 * A reference to another post (Design 03): an inline atom holding only the post's id. Readers see
 * the post's current title; the editor shows it too, looked up through the API.
 */
export const PostRef = Node.create({
  name: "postRef",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-post-ref"),
        renderHTML: (attributes) => ({ "data-post-ref": attributes.id }),
      },
    };
  },

  // Pasting the site's own HTML keeps references (`<a class="post-ref" data-post-ref=…>`).
  parseHTML() {
    return [{ tag: "[data-post-ref]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "post-ref" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(PostRefView, { as: "span" });
  },
});
