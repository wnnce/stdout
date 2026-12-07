import { type Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface UploadedImage {
  url: string;
  width: number | null;
  height: number | null;
  blur?: string | null;
}

const PRELOAD_TIMEOUT_MS = 3000;

/** Warms the browser cache before swapping out the local blob preview so the image does not flash. */
function preloadImage(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    const done = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(done, PRELOAD_TIMEOUT_MS);
    img.onload = done;
    img.onerror = done;
    img.src = url;
  });
}

export type Uploader = (file: File) => Promise<UploadedImage>;

export interface ImageUploadOptions {
  upload: Uploader | null;
  onError: (message: string) => void;
}

type UploadAction =
  { type: "add"; id: symbol; pos: number; previewUrl: string } | { type: "remove"; id: symbol };

const uploadPluginKey = new PluginKey<DecorationSet>("imageUpload");

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    imageUpload: {
      /** Opens the file picker and inserts the chosen images at the cursor. */
      pickImage: () => ReturnType;
    };
  }
}

function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? []).filter((file) => file.type.startsWith("image/"));
}

function createPlaceholder(previewUrl: string): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "image-uploading";
  wrap.setAttribute("role", "status");
  wrap.setAttribute("aria-label", "图片上传中");

  const img = document.createElement("img");
  img.src = previewUrl;
  img.alt = "";
  wrap.append(img);

  const pill = document.createElement("span");
  pill.className = "image-uploading-pill";
  const spinner = document.createElement("span");
  spinner.className = "image-uploading-spinner";
  spinner.setAttribute("aria-hidden", "true");
  pill.append(spinner, document.createTextNode("上传中…"));
  wrap.append(pill);

  return wrap;
}

function findPlaceholderPos(editor: Editor, id: symbol): number | null {
  const set = uploadPluginKey.getState(editor.state);
  const found = set?.find(undefined, undefined, (spec) => spec.id === id);
  return found?.[0]?.from ?? null;
}

function removePlaceholder(editor: Editor, id: symbol): void {
  if (editor.isDestroyed) return;
  const action: UploadAction = { type: "remove", id };
  editor.view.dispatch(
    editor.state.tr.setMeta(uploadPluginKey, action).setMeta("addToHistory", false),
  );
}

async function uploadOne(
  editor: Editor,
  upload: Uploader,
  onError: (message: string) => void,
  file: File,
  pos: number,
): Promise<void> {
  const id = Symbol("image-upload");
  const previewUrl = URL.createObjectURL(file);
  const addAction: UploadAction = { type: "add", id, pos, previewUrl };
  editor.view.dispatch(
    editor.state.tr.setMeta(uploadPluginKey, addAction).setMeta("addToHistory", false),
  );

  try {
    const image = await upload(file);
    await preloadImage(image.url);
    if (editor.isDestroyed) return;
    const target = findPlaceholderPos(editor, id) ?? editor.state.selection.to;
    const removeAction: UploadAction = { type: "remove", id };
    editor
      .chain()
      .command(({ tr }) => {
        tr.setMeta(uploadPluginKey, removeAction);
        return true;
      })
      .insertContentAt(target, {
        type: "image",
        attrs: {
          src: image.url,
          width: image.width,
          height: image.height,
          ...(image.blur ? { blur: image.blur } : {}),
        },
      })
      .run();
  } catch (error) {
    removePlaceholder(editor, id);
    onError(error instanceof Error ? error.message : "图片上传失败");
  } finally {
    URL.revokeObjectURL(previewUrl);
  }
}

async function uploadAndInsert(
  editor: Editor,
  options: ImageUploadOptions,
  files: File[],
  pos?: number,
): Promise<void> {
  const upload = options.upload;
  if (!upload || files.length === 0) return;
  const target = pos ?? editor.state.selection.to;
  await Promise.all(files.map((file) => uploadOne(editor, upload, options.onError, file, target)));
}

/** Uploads images that are pasted, dropped, or picked from the slash menu. */
export const ImageUpload = Extension.create<ImageUploadOptions>({
  name: "imageUpload",

  addOptions() {
    return { upload: null, onError: () => undefined };
  },

  addCommands() {
    return {
      pickImage: () => () => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/png,image/jpeg,image/webp,image/gif,image/avif";
        input.multiple = true;
        input.onchange = () => {
          void uploadAndInsert(this.editor, this.options, imageFiles(input.files));
        };
        input.click();
        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    const { editor, options } = this;
    return [
      new Plugin<DecorationSet>({
        key: uploadPluginKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            let next = set.map(tr.mapping, tr.doc);
            const action = tr.getMeta(uploadPluginKey) as UploadAction | undefined;
            if (action?.type === "add") {
              const pos = Math.max(0, Math.min(action.pos, tr.doc.content.size));
              const widget = Decoration.widget(pos, () => createPlaceholder(action.previewUrl), {
                id: action.id,
                side: 1,
              });
              next = next.add(tr.doc, [widget]);
            } else if (action?.type === "remove") {
              const found = next.find(undefined, undefined, (spec) => spec.id === action.id);
              if (found.length > 0) next = next.remove(found);
            }
            return next;
          },
        },
        props: {
          decorations(state) {
            return uploadPluginKey.getState(state) ?? DecorationSet.empty;
          },
          handlePaste(_view, event) {
            const files = imageFiles(event.clipboardData?.files);
            if (files.length === 0) return false;
            void uploadAndInsert(editor, options, files);
            return true;
          },
          handleDrop(view, event) {
            const files = imageFiles(event.dataTransfer?.files);
            if (files.length === 0) return false;
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
            void uploadAndInsert(editor, options, files, pos);
            return true;
          },
        },
      }),
    ];
  },
});
