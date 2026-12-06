/**
 * Browser-side image upload: large photos are scaled down and converted to WebP before they
 * leave the browser (the server stays free of image libraries). GIFs keep their animation.
 */
import { api, unwrap } from "@/api/client";
import type { UploadedImage } from "@/api/types";

const MAX_DIMENSION = 2400;
const KEEP_AS_IS = new Set(["image/gif", "image/avif"]);

async function prepare(
  file: File,
): Promise<{ blob: Blob; width: number | null; height: number | null }> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return { blob: file, width: null, height: null };
  const { width, height } = bitmap;
  if (KEEP_AS_IS.has(file.type)) {
    bitmap.close();
    return { blob: file, width, height };
  }
  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const webp = await canvas.convertToBlob({ type: "image/webp", quality: 0.86 }).catch(() => null);
  // Keep the original when re-encoding does not help (already small, or no WebP support).
  if (!webp || webp.type !== "image/webp" || (scale === 1 && webp.size >= file.size)) {
    return { blob: file, width, height };
  }
  return { blob: webp, width: w, height: h };
}

/** `secret`: an unguessable object name, for images of locked posts. */
export async function uploadImage(file: File, secret = false): Promise<UploadedImage> {
  const { blob, width, height } = await prepare(file);
  const form = new FormData();
  form.set("file", blob, file.name);
  if (width) form.set("width", String(width));
  if (height) form.set("height", String(height));
  if (secret) form.set("private", "1");
  // The contract types the multipart fields; the body itself is sent as the FormData.
  return unwrap(
    api.POST("/api/media", {
      body: { file: "" },
      bodySerializer: () => form,
    }),
  );
}
