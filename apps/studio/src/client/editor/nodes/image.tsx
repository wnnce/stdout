import ImageBase from "@tiptap/extension-image";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { cn } from "@/lib/cn";

function ImageView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const { src, alt, width, height, caption } = node.attrs as {
    src: string;
    alt: string | null;
    width: number | null;
    height: number | null;
    caption: string | null;
  };
  return (
    <NodeViewWrapper as="figure" className="image" data-drag-handle>
      {/* biome-ignore lint/performance/noImgElement: editor content mirrors the rendered HTML */}
      <img
        src={src}
        alt={alt ?? caption ?? ""}
        width={width ?? undefined}
        height={height ?? undefined}
        className={cn(selected && "ring-2 ring-focus ring-offset-2 ring-offset-canvas")}
      />
      <input
        value={caption ?? ""}
        readOnly={!editor.isEditable}
        onChange={(event) => updateAttributes({ caption: event.target.value })}
        placeholder="添加图片说明"
        className="image-caption"
      />
    </NodeViewWrapper>
  );
}

/** Block image with width/height (to avoid layout shift) and an optional caption. */
export const Image = ImageBase.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null },
      height: { default: null },
      caption: {
        default: null,
        parseHTML: (element) =>
          element.closest("figure")?.querySelector("figcaption")?.textContent ?? null,
        renderHTML: () => ({}),
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
}).configure({ inline: false, allowBase64: false, resize: false });
