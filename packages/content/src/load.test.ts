import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CONTENT_FORMAT, FORMAT_FILE, noteFile, postEditHistory } from "./index";
import { ContentError, loadContent, publicContent } from "./load";
import { serialize } from "./paths";

const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] };
const site = {
  title: "Blog",
  description: "",
  author: "Me",
  timezone: "Asia/Shanghai",
  encryptionGroups: [{ id: "friends" }],
};
const post = (id: string, slug: string, publishedAt: string, extra = {}) => ({
  id,
  slug,
  title: id,
  publishedAt,
  updatedAt: publishedAt,
  doc,
  ...extra,
});

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

async function repo(files: Record<string, unknown>): Promise<string> {
  root = await mkdtemp(join(tmpdir(), "content-"));
  for (const [path, value] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), typeof value === "string" ? value : serialize(value));
  }
  return root;
}

describe("loadContent", () => {
  test("loads and sorts by instant", async () => {
    const dir = await repo({
      "content/site.json": site,
      "content/posts/aaaaaaaa.json": post("aaaaaaaa", "a", "2026-12-01T10:00:00+08:00"),
      "content/posts/bbbbbbbb.json": post("bbbbbbbb", "b", "2026-12-01T03:00:00Z"),
      "content/notes/2026/12/cccccccc.json": {
        id: "cccccccc",
        createdAt: "2026-11-30T16:30:00Z",
        doc,
      },
    });
    const content = await loadContent(dir);
    expect(content.posts.map((p) => p.id)).toEqual(["bbbbbbbb", "aaaaaaaa"]);
    expect(content.notes).toHaveLength(1);
    expect(content.links).toEqual([]);
    expect(content.about).toBeNull();
    expect(content.posts[0]?.comments).toBe(true);
  });

  test("legacy files load with only the modification that can be inferred", async () => {
    const publishedAt = "2026-12-01T10:00:00+08:00";
    const updatedAt = "2026-12-01T03:00:00Z";
    const dir = await repo({
      "content/posts/aaaaaaaa.json": post("aaaaaaaa", "a", publishedAt, { updatedAt }),
      "content/posts/bbbbbbbb.json": post("bbbbbbbb", "b", publishedAt, {
        updatedAt: "2026-12-01T02:00:00Z",
      }),
      [noteFile("cccccccc", publishedAt, "UTC")]: { id: "cccccccc", createdAt: publishedAt, doc },
    });
    const { posts, notes } = await loadContent(dir);
    expect(posts.map(postEditHistory)).toEqual([[updatedAt], []]);
    expect(notes[0]?.editHistory).toEqual([]);
  });

  test("explicit modification histories take precedence and require the new format to read", async () => {
    const publishedAt = "2026-12-01T10:00:00Z";
    const updatedAt = "2026-12-02T10:00:00Z";
    const dir = await repo({
      [FORMAT_FILE]: { format: CONTENT_FORMAT },
      "content/posts/aaaaaaaa.json": post("aaaaaaaa", "a", publishedAt, {
        updatedAt,
        editHistory: [],
      }),
      [noteFile("cccccccc", publishedAt, "UTC")]: {
        id: "cccccccc",
        createdAt: publishedAt,
        editHistory: [updatedAt],
        doc,
      },
    });
    const { posts, notes } = await loadContent(dir);
    expect(posts.map(postEditHistory)).toEqual([[]]);
    expect(notes[0]?.editHistory).toEqual([updatedAt]);
    await expect(loadContent(dir, 0)).rejects.toThrow(`content format ${CONTENT_FORMAT} is newer`);
  });

  test("rejects invalid modification timestamps in posts and notes", async () => {
    const date = "2026-12-01T10:00:00Z";
    const notePath = noteFile("cccccccc", date, "UTC");
    const dir = await repo({
      [FORMAT_FILE]: { format: CONTENT_FORMAT },
      "content/posts/aaaaaaaa.json": post("aaaaaaaa", "a", date, { editHistory: ["2026-12-02"] }),
      [notePath]: { id: "cccccccc", createdAt: date, editHistory: ["bad"], doc },
    });
    const error = await loadContent(dir).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ContentError);
    expect((error as ContentError).problems).toEqual([
      expect.stringContaining("content/posts/aaaaaaaa.json: editHistory.0"),
      expect.stringContaining(`${notePath}: editHistory.0`),
    ]);
  });

  test("reports every problem with its file", async () => {
    const dir = await repo({
      "content/site.json": site,
      "content/posts/aaaaaaaa.json": post("aaaaaaaa", "same", "2026-12-01T10:00:00Z"),
      "content/posts/bbbbbbbb.json": post("bbbbbbbb", "same", "2026-12-01T10:00:00Z", {
        encryption: { group: "nobody" },
      }),
      "content/posts/wrongname.json": post("cccccccc", "c", "2026-12-01T10:00:00Z"),
      "content/posts/broken.json": "{",
      "content/notes/2026/01/dddddddd.json": {
        id: "dddddddd",
        createdAt: "2026-12-01T10:00:00Z",
        doc,
      },
    });
    const error = await loadContent(dir).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ContentError);
    const problems = (error as ContentError).problems.join("\n");
    expect(problems).toContain('slug "same" is also used');
    expect(problems).toContain('encryption group "nobody"');
    expect(problems).toContain("file name must be content/posts/cccccccc.json");
    expect(problems).toContain("content/posts/broken.json");
    expect(problems).toContain("file name must be content/notes/2026/12/dddddddd.json");
  });

  test("series and old slugs: every URL name leads to one post, every series exists", async () => {
    const goNotes = { id: "seriesaa", slug: "go-notes", title: "Go 笔记" };
    const series = [goNotes];
    const dir = await repo({
      "content/site.json": site,
      "content/series.json": series,
      "content/posts/aaaaaaaa.json": post("aaaaaaaa", "a", "2026-12-01T10:00:00Z", {
        aliases: ["old-a"],
        series: "seriesaa",
      }),
      "content/posts/bbbbbbbb.json": post("bbbbbbbb", "b", "2026-12-01T10:00:00Z"),
    });
    const content = await loadContent(dir);
    expect(content.series).toEqual([{ ...goNotes, description: "" }]);
    expect(content.posts.find((p) => p.id === "bbbbbbbb")).toMatchObject({
      aliases: [],
      series: null,
      staleNotice: true,
    });

    await writeFile(
      join(dir, "content/posts/bbbbbbbb.json"),
      serialize(post("bbbbbbbb", "old-a", "2026-12-01T10:00:00Z", { series: "nowhere1" })),
    );
    const error = (await loadContent(dir).catch((e: unknown) => e)) as ContentError;
    expect(error.problems).toEqual([
      'content/posts/bbbbbbbb.json: slug "old-a" is also used by content/posts/aaaaaaaa.json',
      'content/posts/bbbbbbbb.json: series "nowhere1" is not in content/series.json',
    ]);

    const twice = [goNotes, { ...goNotes, id: "seriesbb" }];
    await writeFile(join(dir, "content/series.json"), serialize(twice));
    const again = (await loadContent(dir).catch((e: unknown) => e)) as ContentError;
    expect(again.problems.join("\n")).toContain('slug "go-notes" is used by more than one series');
  });

  test("a post's category must exist", async () => {
    const dir = await repo({
      "content/categories.json": [{ id: "techcat1", slug: "tech", name: "技术" }],
      "content/posts/aaaaaaaa.json": post("aaaaaaaa", "a", "2026-12-01T10:00:00Z", {
        category: "techcat1",
      }),
      "content/posts/bbbbbbbb.json": post("bbbbbbbb", "b", "2026-12-01T10:00:00Z", {
        category: "nowhere1",
      }),
    });
    const error = (await loadContent(dir).catch((e: unknown) => e)) as ContentError;
    expect(error.problems).toEqual([
      'content/posts/bbbbbbbb.json: category "nowhere1" is not in content/categories.json',
    ]);
  });

  test("the public view leaves out private categories, those under them, and their posts", async () => {
    const dir = await repo({
      "content/categories.json": [
        { id: "journal1", slug: "journal", name: "日记", private: true },
        { id: "year2026", slug: "y2026", name: "2026", parent: "journal1" },
        { id: "techcat1", slug: "tech", name: "技术" },
      ],
      "content/posts/aaaaaaaa.json": post("aaaaaaaa", "a", "2026-12-01T10:00:00Z", {
        category: "year2026",
      }),
      "content/posts/bbbbbbbb.json": post("bbbbbbbb", "b", "2026-12-01T10:00:00Z", {
        category: "techcat1",
      }),
      "content/posts/cccccccc.json": post("cccccccc", "c", "2026-12-01T10:00:00Z"),
    });
    const content = publicContent(await loadContent(dir));
    expect(content.posts.map((p) => p.id).sort()).toEqual(["bbbbbbbb", "cccccccc"]);
    expect(content.categories.map((c) => c.id)).toEqual(["techcat1"]);
  });

  test("an empty repository loads with defaults", async () => {
    const content = await loadContent(await repo({}));
    expect(content.site).toMatchObject({ title: "stdout", author: "", timezone: "UTC" });
    expect(content.site.encryptionGroups).toEqual([]);
    expect(content).toMatchObject({
      links: [],
      notices: [],
      about: null,
      categories: [],
      series: [],
      posts: [],
      notes: [],
    });
  });

  test("a site.json from before the address moved to deployment still loads", async () => {
    const dir = await repo({ "content/site.json": { ...site, url: "https://old.test" } });
    expect((await loadContent(dir)).site).not.toHaveProperty("url");
  });

  test("refuses content in a newer format, before reading anything else", async () => {
    const dir = await repo({
      "content/format.json": { format: 3 },
      "content/posts/broken.json": "{",
    });
    const error = (await loadContent(dir, 2).catch((e: unknown) => e)) as ContentError;
    expect(error).toBeInstanceOf(ContentError);
    expect(error.problems).toEqual([
      "content/format.json: content format 3 is newer than this version supports (2): upgrade the blog's code",
    ]);
    await writeFile(join(dir, "content/posts/broken.json"), serialize(post("aaaaaaaa", "a", "2026-12-01T10:00:00Z")));
    await rename(join(dir, "content/posts/broken.json"), join(dir, "content/posts/aaaaaaaa.json"));
    expect((await loadContent(dir, 3)).posts).toHaveLength(1);
  });

  test("rejects an invalid document and site settings", async () => {
    const dir = await repo({
      "content/site.json": { ...site, timezone: "" },
      "content/posts/aaaaaaaa.json": { ...post("aaaaaaaa", "a", "2026-12-01T10:00:00Z"), doc: { type: "x" } },
    });
    const error = (await loadContent(dir).catch((e: unknown) => e)) as ContentError;
    const problems = error.problems.join("\n");
    expect(problems).toContain("timezone");
    expect(problems).toContain("doc: invalid document");
  });
});
