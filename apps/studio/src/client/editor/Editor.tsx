import { EditorContent, useEditor } from "@tiptap/react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { type Doc, toPlainDoc } from "@blog/document/types";
import { BlockHandle } from "./BlockHandle";
import { BubbleToolbar } from "./BubbleToolbar";
import { createExtensions } from "./extensions";
import type { Uploader } from "./image-upload";
import { TableToolbar } from "./TableToolbar";

export interface DocEditorProps {
  initialContent: Doc;
  onChange: (doc: Doc) => void;
  upload: Uploader;
  onError: (message: string) => void;
  /** Compact mode for boxed inputs (e.g. notes): hides the outer block handle. */
  compact?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * The rich-text editor. It is uncontrolled: `initialContent` is read once, changes come out
 * through `onChange`. Remount it (with a `key`) to load a different document.
 */
export function DocEditor({
  initialContent,
  onChange,
  upload,
  onError,
  compact = false,
  placeholder,
  className,
}: DocEditorProps) {
  // Built once: the editor is created with these and never reconfigured.
  const [extensions] = useState(() =>
    createExtensions({
      upload,
      onError,
      ...(placeholder !== undefined ? { placeholder } : {}),
    }),
  );
  const editor = useEditor({
    extensions,
    content: initialContent,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: cn("content doc-editor min-h-96 outline-none", className),
        spellcheck: "false",
      },
    },
    onUpdate: ({ editor: current }) => onChange(toPlainDoc(current.getJSON() as Doc)),
  });

  return (
    <div className="relative">
      {editor ? (
        <>
          <BubbleToolbar editor={editor} />
          <TableToolbar editor={editor} />
          {!compact && <BlockHandle editor={editor} />}
        </>
      ) : null}
      <EditorContent editor={editor} />
    </div>
  );
}
