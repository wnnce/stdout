import { describe, expect, test } from "bun:test";
import { ErrorCode } from "../domain/errors";
import type { MediaStorage } from "../platform/media/s3";
import { steppingClock } from "../testing";
import { detectImageType, MAX_UPLOAD_BYTES, MediaService, mediaKey } from "./media";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

function service(storage: MediaStorage | null = null) {
  return new MediaService({ storage, prefix: "media", now: steppingClock() });
}

describe("media", () => {
  test("detects types from bytes, never SVG", () => {
    expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectImageType(new TextEncoder().encode("RIFF0000WEBPVP8 "))).toBe("image/webp");
    expect(detectImageType(new TextEncoder().encode("<svg/>"))).toBeNull();
  });

  test("keys are content hashes under a dated prefix, or random for secret images", async () => {
    const bytes = new TextEncoder().encode("same");
    const now = new Date("2026-12-06T00:00:00Z");
    const a = await mediaKey(bytes, "image/png", { prefix: "/media/", now, random: false });
    expect(a).toMatch(/^media\/2026\/12\/[0-9a-f]{32}\.png$/);
    expect(await mediaKey(bytes, "image/png", { prefix: "media", now, random: false })).toBe(a);
    const secret = await mediaKey(bytes, "image/png", { prefix: "", now, random: true });
    expect(secret).toMatch(/^2026\/12\//);
  });

  test("uploads are refused without storage, too large, or not an image", async () => {
    const input = { bytes: PNG, width: null, height: null, secret: false };
    await expect(service().upload(input)).rejects.toMatchObject({
      code: ErrorCode.MEDIA_DISABLED,
    });
    const puts: string[] = [];
    const media = service({
      async put(key) {
        puts.push(key);
        return `https://img.test/${key}`;
      },
    });
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(PNG);
    await expect(media.upload({ ...input, bytes: big })).rejects.toThrow("10 MB");
    const svg = new TextEncoder().encode("<svg onload=alert(1)>");
    await expect(media.upload({ ...input, bytes: svg })).rejects.toThrow("只支持");
    expect(puts).toEqual([]);
    expect((await media.upload({ ...input, width: 10 })).width).toBe(10);
  });
});
