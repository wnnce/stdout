import { useBlocker } from "@tanstack/react-router";
import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useState } from "react";
import { confirm } from "@/components/ui/ConfirmDialog";
import { cn } from "@/lib/cn";
import type { Uploader } from "@/lib/upload";
import type { Doc } from "@blog/document/types";
import { BlockHandle } from "./BlockHandle";
import { BubbleToolbar } from "./BubbleToolbar";
import { createExtensions } from "./extensions";
import { TableToolbar } from "./TableToolbar";

export interface DocEditorProps {
  initialContent: Doc;
  /**
   * Called on every change with a reader for the document. Reading serializes the whole document,
   * so a page that does not need it on every key reads it later (when saving).
   */
  onChange: (read: () => Doc) => void;
  upload: Uploader;
  onError: (message: string) => void;
  /**
   * Whether images are still uploading. Their placeholders are not in the document yet, so a
   * page must not publish or submit it until this is false again.
   */
  onUploadingChange?: (uploading: boolean) => void;
  /** The editor, once it exists: for what lives beside it on the page (the outline). */
  onReady?: (editor: Editor) => void;
  /** Compact mode for boxed inputs (e.g. notes): hides the outer block handle. */
  compact?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * The rich-text editor. It is uncontrolled: `initialContent` is read once, changes come out
 * through `onChange`. Remount it (with a `key`) to load a different document. Leaving the page
 * while images are uploading asks first.
 */
export function DocEditor({
  initialContent,
  onChange,
  upload,
  onError,
  onUploadingChange,
  onReady,
  compact = false,
  placeholder,
  className,
}: DocEditorProps) {
  const [uploading, setUploading] = useState(false);
  // Built once: the editor is created with these and never reconfigured.
  const [extensions] = useState(() =>
    createExtensions({
      upload,
      onError,
      onUploadsChange: (count) => setUploading(count > 0),
      ...(placeholder !== undefined ? { placeholder } : {}),
    }),
  );
  const editor = useEditor({
    extensions,
    content: initialContent,
    immediatelyRender: false,
    // ProseMirror's base styles are in content.css (`.doc-editor`), inside our cascade layers.
    // Tiptap's injected copy is unlayered, so it would override every utility class.
    injectCSS: false,
    editorProps: {
      attributes: {
        class: cn("content doc-editor min-h-96 outline-none", className),
        spellcheck: "false",
      },
    },
    onUpdate: ({ editor: current }) => onChange(() => current.getJSON() as Doc),
  });

  useEffect(() => onUploadingChange?.(uploading), [uploading, onUploadingChange]);

  useEffect(() => {
    if (editor) onReady?.(editor);
  }, [editor, onReady]);

  useBlocker({
    shouldBlockFn: async () =>
      !(await confirm({
        title: "图片还在上传",
        description: "离开后正在上传的图片会丢失，确定要离开吗？",
        confirmLabel: "离开",
        tone: "danger",
      })),
    enableBeforeUnload: () => uploading,
    disabled: !uploading,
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
