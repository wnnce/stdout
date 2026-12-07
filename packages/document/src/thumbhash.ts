/**
 * ThumbHash encoding and decoding shared by the studio (at upload time, in the browser) and the
 * renderer (at build / preview time). Web APIs only, so it runs in browsers, Bun and Workers.
 */
import { rgbaToThumbHash, thumbHashToDataURL } from "thumbhash";

/** ThumbHash requires both dimensions to be at most 100 pixels. */
export const THUMB_MAX_DIMENSION = 100;

const MIN_HASH_BYTES = 5;
const MAX_HASH_BYTES = 64;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+=*$/;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array | null {
  if (!BASE64_PATTERN.test(value)) return null;
  try {
    const binary = atob(value);
    if (binary.length < MIN_HASH_BYTES || binary.length > MAX_HASH_BYTES) return null;
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Encodes a downscaled RGBA image (`<= 100px` per side) into a compact base64 ThumbHash. */
export function encodeThumbHash(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray,
): string {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > THUMB_MAX_DIMENSION ||
    height > THUMB_MAX_DIMENSION ||
    rgba.length !== width * height * 4
  ) {
    throw new RangeError(`Invalid ThumbHash input dimensions: ${width}x${height}`);
  }
  return toBase64(rgbaToThumbHash(width, height, rgba));
}

/** Returns a validated base64 ThumbHash string, or null when missing or malformed. */
export function parseThumbHash(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return fromBase64(trimmed) ? trimmed : null;
}

/** Decodes a base64 ThumbHash into an inline `data:image/png;base64,...` placeholder URL. */
export function thumbHashDataUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const bytes = fromBase64(value.trim());
  if (!bytes) return null;
  try {
    const url = thumbHashToDataURL(bytes);
    return url.startsWith("data:image/png;base64,") ? url : null;
  } catch {
    return null;
  }
}
