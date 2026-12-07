import { describe, expect, test } from "bun:test";
import { encodeThumbHash, parseThumbHash, thumbHashDataUrl } from "./thumbhash";

describe("thumbhash", () => {
  test("round-trips a small RGBA bitmap to a compact base64 hash and PNG data URL", () => {
    const width = 4;
    const height = 3;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = 80;
      rgba[i * 4 + 1] = 140;
      rgba[i * 4 + 2] = 220;
      rgba[i * 4 + 3] = 255;
    }

    const hash = encodeThumbHash(width, height, rgba);
    expect(hash.length).toBeLessThan(60);
    expect(parseThumbHash(hash)).toBe(hash);

    const url = thumbHashDataUrl(hash);
    expect(url).toStartWith("data:image/png;base64,");
  });

  test("rejects invalid or oversized inputs cleanly", () => {
    expect(parseThumbHash(null)).toBeNull();
    expect(parseThumbHash("")).toBeNull();
    expect(parseThumbHash("not base64!!!")).toBeNull();
    expect(parseThumbHash("AAAA")).toBeNull();
    expect(parseThumbHash("A".repeat(200))).toBeNull();
    expect(thumbHashDataUrl("not valid")).toBeNull();
    expect(() => encodeThumbHash(101, 10, new Uint8Array(101 * 10 * 4))).toThrow(RangeError);
  });
});
