import { mergeAttributes, Node } from "@tiptap/core";
import {
  NodeViewContent,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from "@tiptap/react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { cn } from "@/lib/cn";
import {
  BLOCK_COLORS,
  type BlockColor,
  DEFAULT_CALLOUT,
  isBlockColor,
} from "@blog/document/constants";
import { COLOR_NAMES, ColorSwatch } from "../ColorSwatch";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      toggleCallout: (attrs?: { color?: BlockColor; emoji?: string }) => ReturnType;
    };
  }
}

const EMOJIS = ["💡", "📌", "✅", "⚠️", "❗", "❓", "🔥", "📝", "🎯", "🚀", "💬", "📖"];

function CalloutView({ node, updateAttributes, editor }: NodeViewProps) {
  const color: BlockColor = isBlockColor(node.attrs.color)
    ? node.attrs.color
    : DEFAULT_CALLOUT.color;
  const emoji = String(node.attrs.emoji ?? "");
  return (
    <NodeViewWrapper className="callout" data-color={color}>
      <Popover>
        <PopoverTrigger asChild disabled={!editor.isEditable}>
          <button
            type="button"
            contentEditable={false}
            className="callout-emoji cursor-pointer rounded-md transition-colors outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-focus-ring"
            aria-label="更改图标和颜色"
          >
            {emoji || "·"}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-64 space-y-3">
          <div className="grid grid-cols-6 gap-1">
            {EMOJIS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => updateAttributes({ emoji: item })}
                className={cn(
                  "flex size-8 cursor-pointer items-center justify-center rounded-md text-title transition-colors outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-focus-ring",
                  item === emoji && "bg-surface-hover",
                )}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {BLOCK_COLORS.map((item) => (
              <ColorSwatch
                key={item}
                color={item}
                kind="soft"
                active={item === color}
                label={COLOR_NAMES[item]}
                onClick={() => updateAttributes({ color: item })}
              />
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <NodeViewContent className="callout-body" />
    </NodeViewWrapper>
  );
}

/** A colored box with an emoji, like Feishu's 高亮块. Holds any blocks. */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      color: {
        default: DEFAULT_CALLOUT.color,
        parseHTML: (element) => element.getAttribute("data-color"),
        renderHTML: (attributes) => ({ "data-color": attributes.color }),
      },
      emoji: {
        default: DEFAULT_CALLOUT.emoji,
        parseHTML: (element) => element.querySelector(".callout-emoji")?.textContent ?? "",
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div.callout", contentElement: ".callout-body" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { class: "callout" }),
      ["span", { class: "callout-emoji" }, String(node.attrs.emoji ?? "")],
      ["div", { class: "callout-body" }, 0],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },

  addCommands() {
    return {
      toggleCallout:
        (attrs) =>
        ({ commands }) =>
          commands.toggleWrap(this.name, { ...DEFAULT_CALLOUT, ...attrs }),
    };
  },
});
