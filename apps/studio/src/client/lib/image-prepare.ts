/**
 * Getting an image ready to upload: large photos are scaled down and converted to WebP (the
 * server stays free of image libraries), and a tiny ThumbHash is computed from the same decoded
 * bitmap for progressive loading on the reading site. Uses only APIs a worker has; it runs in
 * `image-worker.ts`.
 */
import { encodeThumbHash, THUMB_MAX_DIMENSION } from "@blog/document/thumbhash";

const MAX_DIMENSION = 2400;
const WEBP_QUALITY = 0.86;
const KEEP_AS_IS = new Set(["image/gif", "image/avif"]);

export interface PreparedImage {
  readonly blob: Blob;
  /** Null when the browser cannot decode the file: it is uploaded as it is. */
  readonly width: number | null;
  readonly height: number | null;
  readonly blur: string | null;
}

function thumbHash(bitmap: ImageBitmap): string | null {
  try {
    const scale = Math.min(1, THUMB_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    return encodeThumbHash(w, h, ctx.getImageData(0, 0, w, h).data);
  } catch {
    return null;
  }
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return { blob: file, width: null, height: null, blur: null };
  try {
    const { width, height } = bitmap;
    const blur = thumbHash(bitmap);
    if (KEEP_AS_IS.has(file.type)) return { blob: file, width, height, blur };
    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    const canvas = new OffscreenCanvas(w, h);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, w, h);
    const webp = await canvas
      .convertToBlob({ type: "image/webp", quality: WEBP_QUALITY })
      .catch(() => null);
    // Keep the original when re-encoding does not help (already small, or no WebP encoder, as
    // in Safari).
    if (!webp || webp.type !== "image/webp" || (scale === 1 && webp.size >= file.size)) {
      return { blob: file, width, height, blur };
    }
    return { blob: webp, width: w, height: h, blur };
  } finally {
    bitmap.close();
  }
}
