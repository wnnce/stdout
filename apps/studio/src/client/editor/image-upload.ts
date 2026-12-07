import { type Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { UploadedImage, Uploader } from "@/lib/upload";

export interface ImageUploadOptions {
  upload: Uploader | null;
  onError: (message: string) => void;
  /** The number of images still uploading, called whenever it changes. */
  onUploadsChange: (count: number) => void;
}

type UploadAction =
  | { type: "add"; id: symbol; pos: number; side: number; previewUrl: string }
  | { type: "remove"; id: symbol };

const uploadPluginKey = new PluginKey<DecorationSet>("imageUpload");

/**
 * Widgets at one position are shown in order of their `side`: each placeholder gets a larger
 * one than the last, so placeholders added together stay in the order the files were chosen.
 */
let nextSide = 1;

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

function dispatch(editor: Editor, action: UploadAction): void {
  editor.view.dispatch(
    editor.state.tr.setMeta(uploadPluginKey, action).setMeta("addToHistory", false),
  );
}

function placeholderPos(editor: Editor, id: symbol): number | null {
  const set = uploadPluginKey.getState(editor.state);
  return set?.find(undefined, undefined, (spec) => spec.id === id)[0]?.from ?? null;
}

/** Swaps the placeholder for the uploaded image, in one transaction. */
function replacePlaceholder(editor: Editor, id: symbol, image: UploadedImage): void {
  const target = placeholderPos(editor, id) ?? editor.state.selection.to;
  const remove: UploadAction = { type: "remove", id };
  editor
    .chain()
    .command(({ tr }) => {
      tr.setMeta(uploadPluginKey, remove);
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
}

type Outcome = { image: UploadedImage } | { error: unknown };

/**
 * Placeholders go in first, in the order the files were chosen, and images replace them in that
 * same order, whichever upload finishes first. A failed upload only loses its own placeholder.
 */
async function uploadAndInsert(
  editor: Editor,
  options: ImageUploadOptions,
  files: File[],
  pos?: number,
): Promise<void> {
  const upload = options.upload;
  if (!upload || files.length === 0) return;
  const at = pos ?? editor.state.selection.to;
  const uploads = files.map((file) => {
    const id = Symbol("image-upload");
    const previewUrl = URL.createObjectURL(file);
    dispatch(editor, { type: "add", id, pos: at, side: nextSide++, previewUrl });
    // Settled right away, so a failure that arrives before its turn is never unhandled.
    const outcome: Promise<Outcome> = upload(file).then(
      (image) => ({ image }),
      (error: unknown) => ({ error }),
    );
    return { id, previewUrl, outcome };
  });
  for (const { id, previewUrl, outcome } of uploads) {
    const result = await outcome;
    if (!editor.isDestroyed) {
      if ("image" in result) {
        replacePlaceholder(editor, id, result.image);
      } else {
        dispatch(editor, { type: "remove", id });
        options.onError(result.error instanceof Error ? result.error.message : "图片上传失败");
      }
    }
    URL.revokeObjectURL(previewUrl);
  }
}

function countPlaceholders(set: DecorationSet | undefined): number {
  return set?.find().length ?? 0;
}

/** Uploads images that are pasted, dropped, or picked from the slash menu. */
export const ImageUpload = Extension.create<ImageUploadOptions>({
  name: "imageUpload",

  addOptions() {
    return { upload: null, onError: () => undefined, onUploadsChange: () => undefined };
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
                side: action.side,
              });
              next = next.add(tr.doc, [widget]);
            } else if (action?.type === "remove") {
              const found = next.find(undefined, undefined, (spec) => spec.id === action.id);
              if (found.length > 0) next = next.remove(found);
            }
            return next;
          },
        },
        // Every placeholder is an upload in flight: report the count when it changes.
        view: () => {
          let reported = 0;
          return {
            update(view) {
              const count = countPlaceholders(uploadPluginKey.getState(view.state));
              if (count === reported) return;
              reported = count;
              options.onUploadsChange(count);
            },
          };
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
