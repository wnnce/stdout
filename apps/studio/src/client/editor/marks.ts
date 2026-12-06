import { Mark } from "@tiptap/core";
import { type BlockColor, isBlockColor } from "@blog/document/constants";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    colorMarks: {
      setHighlight: (color: BlockColor) => ReturnType;
      unsetHighlight: () => ReturnType;
      setTextColor: (color: BlockColor) => ReturnType;
      unsetTextColor: () => ReturnType;
    };
  }
}

/** Background highlight from the content palette: `<mark data-color>`. */
export const Highlight = Mark.create({
  name: "highlight",
  addAttributes() {
    return {
      color: {
        default: "yellow",
        parseHTML: (element) => {
          const color = element.getAttribute("data-color");
          return isBlockColor(color) ? color : "yellow";
        },
        renderHTML: (attributes) => ({ "data-color": attributes.color }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "mark" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["mark", HTMLAttributes, 0];
  },
  addCommands() {
    return {
      setHighlight:
        (color) =>
        ({ commands }) =>
          commands.setMark(this.name, { color }),
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});

/** Text color from the content palette: `<span data-text-color>`. */
export const TextColor = Mark.create({
  name: "textColor",
  addAttributes() {
    return {
      color: {
        default: "red",
        parseHTML: (element) => {
          const color = element.getAttribute("data-text-color");
          return isBlockColor(color) ? color : "red";
        },
        renderHTML: (attributes) => ({ "data-text-color": attributes.color }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-text-color]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", HTMLAttributes, 0];
  },
  addCommands() {
    return {
      setTextColor:
        (color) =>
        ({ commands }) =>
          commands.setMark(this.name, { color }),
      unsetTextColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});
