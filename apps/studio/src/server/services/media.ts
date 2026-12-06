/**
 * Image uploads. The browser shrinks photos to WebP first; the studio checks the bytes (never
 * the claimed type) and names the object by its SHA-256 so it can be cached forever. Images of
 * locked posts get a random name instead, so their URLs cannot be guessed from the content.
 */
import type { Clock } from "../domain/clock";
import { ErrorCode, ServiceUnavailableError, ValidationError } from "../domain/errors";
import { MEDIA_TYPES, type MediaStorage, type MediaType } from "../platform/media/s3";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface UploadInput {
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** Dimensions measured by the browser, stored with the image node. */
  readonly width: number | null;
  readonly height: number | null;
  /** An unguessable name, for images of locked posts. */
  readonly secret: boolean;
}

export interface UploadedImage {
  readonly url: string;
  readonly width: number | null;
  readonly height: number | null;
}

export interface MediaServiceDeps {
  /** Null when S3 is not configured: uploads are refused. */
  readonly storage: MediaStorage | null;
  /** Path prefix inside the bucket. */
  readonly prefix: string;
  readonly now: Clock;
}

export class MediaService {
  constructor(private readonly deps: MediaServiceDeps) {}

  get enabled(): boolean {
    return this.deps.storage !== null;
  }

  async upload(input: UploadInput): Promise<UploadedImage> {
    const { storage } = this.deps;
    if (!storage) {
      throw new ServiceUnavailableError("没有配置 S3，无法上传图片", ErrorCode.MEDIA_DISABLED);
    }
    if (input.bytes.byteLength > MAX_UPLOAD_BYTES) {
      throw new ValidationError("图片不能超过 10 MB");
    }
    const type = detectImageType(input.bytes);
    if (!type) throw new ValidationError("只支持 PNG、JPEG、WebP、GIF、AVIF 图片");
    const key = await mediaKey(input.bytes, type, {
      prefix: this.deps.prefix,
      now: this.deps.now(),
      random: input.secret,
    });
    const url = await storage.put(key, input.bytes, type);
    return { url, width: input.width, height: input.height };
  }
}

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((byte, i) => bytes[offset + i] === byte);
}

/** The image type from the file's magic bytes. SVG is never accepted: it can carry script. */
export function detectImageType(bytes: Uint8Array): MediaType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }
  if (startsWith(bytes, [0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69], 4)) return "image/avif";
  return null;
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** `<prefix>/<yyyy>/<mm>/<name>.<ext>` */
export async function mediaKey(
  bytes: Uint8Array<ArrayBuffer>,
  type: MediaType,
  options: { prefix: string; now: Date; random: boolean },
): Promise<string> {
  const source = options.random ? crypto.getRandomValues(new Uint8Array(32)) : bytes;
  const name = (await sha256Hex(source)).slice(0, 32);
  const month = String(options.now.getUTCMonth() + 1).padStart(2, "0");
  const prefix = options.prefix.replace(/^\/+|\/+$/g, "");
  return `${prefix ? `${prefix}/` : ""}${options.now.getUTCFullYear()}/${month}/${name}.${MEDIA_TYPES[type]}`;
}
