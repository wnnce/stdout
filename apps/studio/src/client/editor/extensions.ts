import { type Editor, Extension, type Extensions } from "@tiptap/core";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Mathematics } from "@tiptap/extension-mathematics";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { ImageUpload, type ImageUploadOptions } from "./image-upload";
import { Highlight, TextColor } from "./marks";
import { Callout } from "./nodes/callout";
import { CodeHighlight } from "./code-highlight";
import { CodeBlock } from "./nodes/code-block";
import { Image } from "./nodes/image";
import { Mermaid } from "./nodes/mermaid";
import { PostRef } from "./nodes/post-ref";
import { PostRefSuggestion } from "./refs/extension";
import { SlashCommand } from "./slash/extension";

function editLatex(current: string): string | null {
  const value = window.prompt("编辑 LaTeX 公式", current);
  return value === null ? null : value.trim();
}

export interface EditorExtensionOptions extends ImageUploadOptions {
  /** Paragraph placeholder text; defaults to the full-document hint. */
  placeholder?: string;
}

/**
 * Everything the editor understands. Node and mark names must match what
 * `document/render.ts` renders for readers.
 */
export function createExtensions({
  placeholder = "输入“/”插入内容，“[[”引用文章",
  ...upload
}: EditorExtensionOptions): Extensions {
  // The math click handlers are configured before the editor exists; this captures it.
  const box: { editor: Editor | null } = { editor: null };
  const CaptureEditor = Extension.create({
    name: "captureEditor",
    onCreate({ editor }) {
      box.editor = editor;
    },
    onDestroy() {
      box.editor = null;
    },
  });

  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      codeBlock: false,
      link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      dropcursor: { color: "var(--color-blue-solid)", width: 2 },
    }),
    CodeBlock,
    CodeHighlight,
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
    Image,
    Callout,
    Mermaid,
    PostRef,
    Highlight,
    TextColor,
    Mathematics.configure({
      // HTML only, as the site renders it. MathML would load the browser's MathML style sheet,
      // whose `mprescripts ~ :nth-child(2n+1)` makes every inserted or removed block restyle
      // all the blocks after it.
      katexOptions: { throwOnError: false, output: "html" },
      blockOptions: {
        onClick: (node, pos) => {
          const latex = editLatex(String(node.attrs.latex ?? ""));
          if (latex !== null) box.editor?.chain().updateBlockMath({ latex, pos }).focus().run();
        },
      },
      inlineOptions: {
        onClick: (node, pos) => {
          const latex = editLatex(String(node.attrs.latex ?? ""));
          if (latex !== null) box.editor?.chain().updateInlineMath({ latex, pos }).focus().run();
        },
      },
    }),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === "heading" ? "标题" : placeholder),
    }),
    SlashCommand,
    PostRefSuggestion,
    ImageUpload.configure(upload),
    CaptureEditor,
  ];
}
