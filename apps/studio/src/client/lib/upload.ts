/**
 * Browser-side image upload: large photos are scaled down and converted to WebP before they
 * leave the browser (the server stays free of image libraries), and a tiny ThumbHash is computed
 * from the same decoded bitmap for progressive loading on the reading site.
 */
import { encodeThumbHash, THUMB_MAX_DIMENSION } from "@blog/document/thumbhash";
import { api, unwrap } from "@/api/client";
import type { UploadedImage } from "@/editor/image-upload";

const MAX_DIMENSION = 2400;
const KEEP_AS_IS = new Set(["image/gif", "image/avif"]);

function computeThumbHash(bitmap: ImageBitmap): string | null {
  try {
    const scale = Math.min(1, THUMB_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    return encodeThumbHash(w, h, data);
  } catch {
    return null;
  }
}

async function prepare(
  file: File,
): Promise<{ blob: Blob; width: number | null; height: number | null; blur: string | null }> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return { blob: file, width: null, height: null, blur: null };
  const { width, height } = bitmap;
  const blur = computeThumbHash(bitmap);
  if (KEEP_AS_IS.has(file.type)) {
    bitmap.close();
    return { blob: file, width, height, blur };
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
    return { blob: file, width, height, blur };
  }
  return { blob: webp, width: w, height: h, blur };
}

/** `secret`: an unguessable object name, for images of locked posts. */
export async function uploadImage(file: File, secret = false): Promise<UploadedImage> {
  const { blob, width, height, blur } = await prepare(file);
  const form = new FormData();
  form.set("file", blob, file.name);
  if (width) form.set("width", String(width));
  if (height) form.set("height", String(height));
  if (secret) form.set("private", "1");
  // The contract types the multipart fields; the body itself is sent as the FormData.
  const uploaded = await unwrap(
    api.POST("/api/media", {
      body: { file: "" },
      bodySerializer: () => form,
    }),
  );
  return { ...uploaded, blur };
}
