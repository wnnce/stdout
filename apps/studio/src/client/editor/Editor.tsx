import type { Doc } from "@blog/document/types";
import { useBlocker } from "@tanstack/react-router";
import type { EditorView } from "prosemirror-view";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { confirm } from "@/components/ui/ConfirmDialog";
import { cn } from "@/lib/cn";
import type { Uploader } from "@/lib/upload";
import { fromDoc, toDoc } from "./chunks";
import { EditorController } from "./controller";
import { createEditorView } from "./setup";
import { BlockHandle } from "./ui/BlockHandle";
import { BubbleToolbar } from "./ui/BubbleToolbar";
import { NodeMenus } from "./ui/NodeMenus";
import { SuggestionMenu } from "./ui/SuggestionMenu";
import { TableControls } from "./ui/TableControls";

/** What pages beside the editor use: its view (the outline reads headings) and changes. */
export interface EditorHandle {
  readonly view: EditorView;
  /** The stored document (serializes the whole document: read it when needed, not per key). */
  read(): Doc;
  /** Called after each change to the document. */
  subscribe(listener: () => void): () => void;
}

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
  onReady?: (editor: EditorHandle) => void;
  /** Compact mode for boxed inputs (notes): no block handle. */
  compact?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * The rich-text editor (Design 08): ProseMirror, with React only for the menus and handles around
 * it. Uncontrolled: `initialContent` is read once, changes come out through `onChange`. Remount it
 * (with a `key`) to load another document. Leaving the page while images upload asks first.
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
  const [controller] = useState(
    () =>
      new EditorController({
        upload,
        onError: (message) => onError(message),
        onUploadsChange: (count) => setUploading(count > 0),
      }),
  );
  const [initial] = useState(initialContent);
  const [ready, setReady] = useState(false);
  const mount = useRef<HTMLDivElement>(null);
  const changed = useEffectEvent((read: () => Doc) => onChange(read));
  const readyEvent = useEffectEvent((handle: EditorHandle) => onReady?.(handle));
  const listeners = useRef(new Set<() => void>());

  useEffect(() => {
    const element = mount.current;
    if (!element) return;
    const view = createEditorView(element, {
      doc: fromDoc(initial),
      controller,
      placeholder,
      className: cn("content doc-editor min-h-96 outline-none", className),
      onDocChange: () => {
        changed(() => toDoc(view.state.doc));
        for (const listener of listeners.current) listener();
      },
    });
    controller.attach(view);
    // Focus moving between the editor and its menus changes what the menus show.
    const onFocus = () => setTimeout(() => controller.notify());
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onFocus);
    setReady(true);
    readyEvent({
      view,
      read: () => toDoc(view.state.doc),
      subscribe: (listener) => {
        listeners.current.add(listener);
        return () => {
          listeners.current.delete(listener);
        };
      },
    });
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onFocus);
      controller.attach(null);
      view.destroy();
    };
  }, [controller, initial, placeholder, className]);

  useEffect(() => onUploadingChange?.(uploading), [uploading, onUploadingChange]);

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
      <div ref={mount} />
      {ready && (
        <>
          <SuggestionMenu controller={controller} />
          <BubbleToolbar controller={controller} />
          <NodeMenus controller={controller} />
          <TableControls controller={controller} />
          {!compact && <BlockHandle controller={controller} />}
        </>
      )}
    </div>
  );
}
