import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { ContentConflictError } from "../../domain/errors";
import { tempRepo } from "../../testing";
import { LocalStore } from "./local";
import { blobSha } from "./types";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe("LocalStore", () => {
  test("several files in one git commit, refused as a whole on any stale sha", async () => {
    root = await tempRepo({ "content/a.json": { v: 1 } });
    const store = new LocalStore(root, true);
    const a = await store.read("content/a.json");
    await store.commitMany("content: two files", [
      { path: "content/a.json", content: "A\n", expectedSha: a?.sha ?? null },
      { path: "content/b.json", content: "B\n", expectedSha: null },
    ]);
    expect((await store.history("content/b.json"))[0]?.message).toBe("content: two files");
    expect((await store.history("content/a.json"))[0]?.message).toBe("content: two files");

    const attempt = store.commitMany("content: stale", [
      { path: "content/a.json", content: "A2\n", expectedSha: blobSha("A\n") },
      { path: "content/b.json", content: "B2\n", expectedSha: null },
    ]);
    await expect(attempt).rejects.toEqual(new ContentConflictError(["content/b.json"]));
    expect((await store.read("content/a.json"))?.content).toBe("A\n");
  });
});
