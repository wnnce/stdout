import { type Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

export interface UploadedImage {
  url: string;
  width: number | null;
  height: number | null;
}

export type Uploader = (file: File) => Promise<UploadedImage>;

export interface ImageUploadOptions {
  upload: Uploader | null;
  onError: (message: string) => void;
}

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

async function uploadAndInsert(
  editor: Editor,
  options: ImageUploadOptions,
  files: File[],
  pos?: number,
): Promise<void> {
  if (!options.upload) return;
  let at = pos;
  for (const file of files) {
    try {
      const image = await options.upload(file);
      const target = at ?? editor.state.selection.to;
      editor
        .chain()
        .insertContentAt(target, {
          type: "image",
          attrs: { src: image.url, width: image.width, height: image.height },
        })
        .run();
      at = undefined;
    } catch (error) {
      options.onError(error instanceof Error ? error.message : "图片上传失败");
    }
  }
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
      new Plugin({
        key: new PluginKey("imageUpload"),
        props: {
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
