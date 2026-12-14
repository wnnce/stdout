/** Images pasted, dropped or picked: a placeholder while uploading, then the image. */
import { Plugin, PluginKey, type EditorState } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import type { UploadedImage } from "@/lib/upload";
import type { EditorController } from "../controller";
import { nodeTypes } from "../schema";

type UploadAction =
  | { type: "add"; id: symbol; pos: number; side: number; previewUrl: string }
  | { type: "remove"; id: symbol };

const uploadKey = new PluginKey<DecorationSet>("imageUpload");

/**
 * Widgets at one position are shown in order of their `side`: each placeholder gets a larger
 * one than the last, so placeholders added together stay in the order the files were chosen.
 */
let nextSide = 1;

const ACCEPTED = "image/png,image/jpeg,image/webp,image/gif,image/avif";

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
  const pill = document.createElement("span");
  pill.className = "image-uploading-pill";
  const spinner = document.createElement("span");
  spinner.className = "image-uploading-spinner";
  spinner.setAttribute("aria-hidden", "true");
  pill.append(spinner, document.createTextNode("上传中…"));
  wrap.append(img, pill);
  return wrap;
}

function act(view: EditorView, action: UploadAction): void {
  view.dispatch(view.state.tr.setMeta(uploadKey, action).setMeta("addToHistory", false));
}

function placeholderPos(state: EditorState, id: symbol): number | null {
  return (
    uploadKey.getState(state)?.find(undefined, undefined, (spec) => spec.id === id)[0]?.from ?? null
  );
}

/** Swaps the placeholder for the uploaded image, in one transaction. */
function replacePlaceholder(view: EditorView, id: symbol, image: UploadedImage): void {
  const at = placeholderPos(view.state, id) ?? view.state.selection.to;
  const node = nodeTypes.image.create({
    src: image.url,
    width: image.width,
    height: image.height,
    blur: image.blur ?? null,
  });
  const tr = view.state.tr.setMeta(uploadKey, { type: "remove", id } satisfies UploadAction);
  const $at = tr.doc.resolve(at);
  // Images are blocks: inside a textblock the image goes after it.
  const target = $at.parent.isTextblock ? $at.after() : at;
  view.dispatch(tr.insert(target, node));
}

type Outcome = { image: UploadedImage } | { error: unknown };

/**
 * Placeholders go in first, in the order the files were chosen, and images replace them in that
 * same order, whichever upload finishes first. A failed upload only loses its own placeholder.
 */
export async function uploadImages(
  view: EditorView,
  controller: EditorController,
  files: readonly File[],
  pos?: number,
): Promise<void> {
  const { upload, onError } = controller.uploads;
  if (!upload || files.length === 0) return;
  const at = pos ?? view.state.selection.to;
  const uploads = files.map((file) => {
    const id = Symbol("image-upload");
    const previewUrl = URL.createObjectURL(file);
    act(view, { type: "add", id, pos: at, side: nextSide++, previewUrl });
    // Settled right away, so a failure that arrives before its turn is never unhandled.
    const outcome: Promise<Outcome> = upload(file).then(
      (image) => ({ image }),
      (error: unknown) => ({ error }),
    );
    return { id, previewUrl, outcome };
  });
  for (const { id, previewUrl, outcome } of uploads) {
    const result = await outcome;
    if (!view.isDestroyed) {
      if ("image" in result) {
        replacePlaceholder(view, id, result.image);
      } else {
        act(view, { type: "remove", id });
        onError(result.error instanceof Error ? result.error.message : "图片上传失败");
      }
    }
    URL.revokeObjectURL(previewUrl);
  }
}

/** Opens the file picker and uploads the chosen images at the cursor. */
export function pickImages(view: EditorView, controller: EditorController): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ACCEPTED;
  input.multiple = true;
  input.onchange = () => {
    void uploadImages(view, controller, imageFiles(input.files));
  };
  input.click();
}

export function uploadPlugin(controller: EditorController): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: uploadKey,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, set) {
        let next = set.map(tr.mapping, tr.doc);
        const action = tr.getMeta(uploadKey) as UploadAction | undefined;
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
          const count = uploadKey.getState(view.state)?.find().length ?? 0;
          if (count === reported) return;
          reported = count;
          controller.uploads.onUploadsChange(count);
        },
      };
    },
    props: {
      decorations: (state) => uploadKey.getState(state) ?? DecorationSet.empty,
      handlePaste(view, event) {
        const files = imageFiles(event.clipboardData?.files);
        if (files.length === 0) return false;
        void uploadImages(view, controller, files);
        return true;
      },
      handleDrop(view, event) {
        const files = imageFiles(event.dataTransfer?.files);
        if (files.length === 0) return false;
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void uploadImages(view, controller, files, pos);
        return true;
      },
    },
  });
}
