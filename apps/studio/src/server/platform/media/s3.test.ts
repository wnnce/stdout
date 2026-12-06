import { describe, expect, test } from "bun:test";
import { S3Storage } from "./s3";

describe("S3 storage", () => {
  test("PUTs a signed request to the bucket, path style", async () => {
    let seen: Request | undefined;
    const storage = new S3Storage(
      {
        endpoint: "https://s3.example.com/",
        bucket: "blog",
        accessKeyId: "AKID",
        secretAccessKey: "secret",
        region: "us-east-1",
        publicUrl: "https://img.example.com/",
      },
      (async (request: Request) => {
        seen = request;
        return new Response(null, { status: 200 });
      }) as typeof fetch,
    );
    const url = await storage.put(
      "media/2026/12/abc.webp",
      new Uint8Array([1, 2, 3]),
      "image/webp",
    );
    expect(url).toBe("https://img.example.com/media/2026/12/abc.webp");
    expect(seen?.method).toBe("PUT");
    expect(seen?.url).toBe("https://s3.example.com/blog/media/2026/12/abc.webp");
    expect(seen?.headers.get("authorization")).toStartWith("AWS4-HMAC-SHA256 Credential=AKID/");
    expect(seen?.headers.get("content-type")).toBe("image/webp");
  });
});
