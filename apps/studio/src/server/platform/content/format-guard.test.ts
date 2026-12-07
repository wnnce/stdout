import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { FORMAT_FILE, serialize } from "@blog/content";
import { ContentFormatError, ErrorCode } from "../../domain/errors";
import { tempRepo } from "../../testing";
import { FormatGuardedStore } from "./format-guard";
import { LocalStore } from "./local";

const POST = "content/posts/a.json";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const formatOf = async () => {
  const file = Bun.file(join(root, FORMAT_FILE));
  return (await file.exists()) ? ((await file.json()) as { format: number }).format : null;
};

describe("FormatGuardedStore", () => {
  test("content in this code's format is written as it is, without a format file at 0", async () => {
    root = await tempRepo();
    await new FormatGuardedStore(new LocalStore(root), 0).commit("add", { path: POST, content: "{}\n" }, null);
    expect(await Bun.file(join(root, POST)).text()).toBe("{}\n");
    expect(await formatOf()).toBeNull();
  });

  test("older content: the format is recorded once, in its own commit, before the change", async () => {
    root = await tempRepo();
    const store = new FormatGuardedStore(new LocalStore(root, true), 2);
    await store.commit("content: add a", { path: POST, content: "{}\n" }, null);
    expect(await formatOf()).toBe(2);
    await store.commit("content: add b", { path: "content/posts/b.json", content: "{}\n" }, null);
    const log = Bun.spawnSync(["git", "log", "--format=%s"], { cwd: root }).stdout.toString();
    expect(log.trim().split("\n")).toEqual([
      "content: add b",
      "content: add a",
      "content: record content format 2",
      "init",
    ]);
  });

  test("newer content is refused and nothing is written", async () => {
    root = await tempRepo({ [FORMAT_FILE]: { format: 3 } });
    const store = new FormatGuardedStore(new LocalStore(root), 2);
    const error = await store
      .commit("add", { path: POST, content: "{}\n" }, null)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ContentFormatError);
    expect(error).toMatchObject({ status: 409, code: ErrorCode.CONTENT_FORMAT_TOO_NEW });
    expect((error as Error).message).toContain("内容格式是 3");
    expect(await Bun.file(join(root, POST)).exists()).toBe(false);
    expect(await Bun.file(join(root, FORMAT_FILE)).text()).toBe(serialize({ format: 3 }));
  });

  test("reads pass through, whatever the format", async () => {
    root = await tempRepo({ [FORMAT_FILE]: { format: 3 }, [POST]: { a: 1 } });
    const store = new FormatGuardedStore(new LocalStore(root), 2);
    expect((await store.read(POST))?.content).toBe(serialize({ a: 1 }));
  });
});
