import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { AppError, ContentConflictError, ErrorCode } from "../domain/errors";
import { createStudio, doc, tempRepo } from "../testing";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

async function setup(files?: Record<string, unknown>) {
  root = await tempRepo(files);
  return createStudio(root);
}

const file = (path: string) => Bun.file(join(root, path));

const post = (id: string, slug: string, title: string, updatedAt: string, tags: string[] = []) => ({
  id,
  slug,
  title,
  tags,
  publishedAt: "2026-01-01T00:00:00Z",
  updatedAt,
  doc: doc(title),
});

describe("post drafts and publishing", () => {
  test("draft → publish → edit → publish again → restore an old version", async () => {
    const { posts } = await setup();
    const { id } = await posts.create();
    const created = await posts.get(id);
    expect(created.status).toBe("draft");
    await posts.saveDraft(
      id,
      {
        ...created.post,
        title: "你好",
        publishedAt: "2026-01-01T00:00:00Z",
        slug: "hello",
        tags: ["Go", "go", " Rust "],
        doc: doc("正文"),
      },
      created.draftUpdatedAt,
    );
    expect((await posts.list()).items[0]).toMatchObject({ id, status: "draft", title: "你好" });

    await posts.publish(id);
    const published = JSON.parse(await file(`content/posts/${id}.json`).text());
    expect(published).toMatchObject({ slug: "hello", title: "你好", tags: ["Go", "Rust"] });
    expect(published.publishedAt).toBe("2026-01-01T00:00:00Z");
    expect(published.updatedAt).not.toBe(published.publishedAt);
    expect(published.editHistory).toEqual([]);
    expect((await posts.get(id)).status).toBe("published");

    const again = await posts.get(id);
    await posts.saveDraft(id, { ...again.post, title: "你好 2" }, null);
    expect((await posts.get(id)).status).toBe("changed");
    await posts.publish(id, "retitle");
    const second = JSON.parse(await file(`content/posts/${id}.json`).text());
    expect(second.title).toBe("你好 2");
    expect(second.publishedAt).toBe(published.publishedAt);
    expect(second.editHistory).toEqual([second.updatedAt]);

    const revisions = await posts.revisions(id);
    expect(revisions.map((r) => r.message)).toEqual(["content: retitle", "content: publish hello"]);
    await posts.restore(id, revisions[1]?.commit ?? "");
    const restored = await posts.get(id);
    expect(restored.status).toBe("changed");
    expect(restored.post.title).toBe("你好");
    expect(restored.post).not.toHaveProperty("editHistory");

    await posts.publish(id);
    const third = await file(`content/posts/${id}.json`).json();
    expect(third.title).toBe("你好");
    expect(third.editHistory).toEqual([second.updatedAt, third.updatedAt]);
  });

  test("the first edit of a legacy post carries forward its inferred modification", async () => {
    const path = "content/posts/legacy01.json";
    const lastEdit = "2026-02-01T00:00:00Z";
    const { posts } = await setup({ [path]: post("legacy01", "old", "Old", lastEdit) });
    await posts.update("legacy01", { title: "Updated" }, null);
    await posts.publish("legacy01");
    const published = await file(path).json();
    expect(published.editHistory).toEqual([lastEdit, published.updatedAt]);
  });

  test("a stale draft save and a file changed elsewhere are conflicts", async () => {
    const { posts } = await setup();
    const { id } = await posts.create();
    const { post, draftUpdatedAt } = await posts.get(id);
    await posts.saveDraft(id, { ...post, title: "a" }, draftUpdatedAt);
    const stale = posts.saveDraft(id, { ...post, title: "b" }, draftUpdatedAt);
    await expect(stale).rejects.toMatchObject({ status: 409, code: ErrorCode.DRAFT_CONFLICT });

    const latest = (await posts.get(id)).draftUpdatedAt;
    await posts.saveDraft(id, { ...post, title: "a", slug: "a" }, latest);
    await posts.publish(id);
    await posts.saveDraft(id, { ...(await posts.get(id)).post, title: "mine" }, null);
    // Someone edits the published file directly.
    const path = join(root, `content/posts/${id}.json`);
    const edited = JSON.parse(await Bun.file(path).text());
    const external = { ...edited, title: "theirs" };
    await Bun.write(path, JSON.stringify(external));
    await expect(posts.publish(id)).rejects.toBeInstanceOf(ContentConflictError);
    expect(await Bun.file(path).json()).toEqual(external);
  });

  test("publishing checks the title, the slug and the encryption group", async () => {
    const { posts } = await setup({
      "content/posts/other123.json": post("other123", "taken", "Other", "2026-01-01T00:00:00Z"),
    });
    const { id } = await posts.create();
    const { post: draft } = await posts.get(id);
    let at = (await posts.get(id)).draftUpdatedAt;
    const save = async (patch: object) => {
      at = await posts.saveDraft(id, { ...draft, title: "T", ...patch }, at);
    };
    await save({ title: "" });
    await expect(posts.publish(id)).rejects.toThrow("title");
    await save({ slug: "taken" });
    await expect(posts.publish(id)).rejects.toThrow("已被其他文章使用");
    await save({ slug: "Bad Slug" });
    await expect(posts.publish(id)).rejects.toThrow("slug");
    await save({ slug: "ok", encryption: { group: "nobody" } });
    await expect(posts.publish(id)).rejects.toThrow("加密分组");
    await save({ slug: "ok", encryption: { group: "friends" } });
    await posts.publish(id);
  });

  test("a renamed post keeps its old slugs, and no other post may take them", async () => {
    const { posts } = await setup({
      "content/posts/other123.json": post("other123", "other", "Other", "2026-01-01T00:00:00Z"),
    });
    const { id } = await posts.create();
    const rename = async (slug: string) => {
      const { post: draft, draftUpdatedAt } = await posts.get(id);
      await posts.saveDraft(id, { ...draft, title: "T", slug }, draftUpdatedAt);
      await posts.publish(id);
      return JSON.parse(await file(`content/posts/${id}.json`).text()).aliases;
    };
    expect(await rename("first")).toEqual([]);
    expect(await rename("second")).toEqual(["first"]);
    expect(await rename("third")).toEqual(["first", "second"]);
    // Back to an old name: it is the slug again, not an alias.
    expect(await rename("first")).toEqual(["second", "third"]);
    expect((await posts.get(id)).aliases).toEqual(["second", "third"]);
    // The draft holds what the author edits; publishing keeps the aliases.
    expect((await posts.get(id)).post).not.toHaveProperty("aliases");

    const other = await posts.get("other123");
    await posts.saveDraft("other123", { ...other.post, slug: "second" }, null);
    await expect(posts.publish("other123")).rejects.toThrow("是《T》以前的链接");
  });

  test("a post joins only a series that exists", async () => {
    const { posts, series } = await setup();
    await series.save([{ id: "seriesaa", slug: "db", title: "数据库" }], null);
    const { id } = await posts.create({ title: "T", slug: "t", series: "missing1" });
    await expect(posts.publish(id)).rejects.toThrow("系列不存在");
    await posts.update(id, { series: "seriesaa" }, (await posts.get(id)).draftUpdatedAt);
    await posts.publish(id);
    const published = JSON.parse(await file(`content/posts/${id}.json`).text());
    expect(published).toMatchObject({ series: "seriesaa", staleNotice: true });
  });

  test("drafts saved before series and stale notices existed are still read", async () => {
    const { posts, drafts } = await setup();
    const { id } = await posts.create({ title: "Old" });
    const { post: draft } = await posts.get(id);
    const { series: _series, staleNotice: _stale, ...older } = draft;
    const [listed] = await drafts.summaries("post:");
    await drafts.put(`post:${id}`, { data: older, summary: listed?.summary ?? null });
    expect((await posts.get(id)).post).toMatchObject({
      title: "Old",
      series: null,
      staleNotice: true,
    });
  });

  test("unpublishing keeps a draft; deleting removes everything", async () => {
    const { posts } = await setup();
    const { id } = await posts.create();
    const { post: draft, draftUpdatedAt } = await posts.get(id);
    await posts.saveDraft(id, { ...draft, title: "T", slug: "t" }, draftUpdatedAt);
    await posts.publish(id);
    await posts.update(id, { title: "T2" }, null);
    await posts.publish(id);
    await posts.unpublish(id);
    expect(await file(`content/posts/${id}.json`).exists()).toBe(false);
    expect((await posts.get(id)).status).toBe("draft");
    // The draft is based on nothing again: publishing creates the file anew.
    await posts.publish(id);
    expect(await file(`content/posts/${id}.json`).json()).toMatchObject({ editHistory: [] });
    await posts.remove(id);
    await expect(posts.get(id)).rejects.toMatchObject({ code: ErrorCode.POST_NOT_FOUND });
  });

  test("a never-published draft cannot be discarded, and an unknown revision is not found", async () => {
    const { posts } = await setup();
    const { id } = await posts.create();
    await expect(posts.discardDraft(id)).rejects.toBeInstanceOf(AppError);
    await expect(posts.restore(id, "abcdef0")).rejects.toMatchObject({
      code: ErrorCode.REVISION_NOT_FOUND,
    });
  });
});

describe("post listing", () => {
  test("filtered by text and status, paged, newest edit first", async () => {
    const files: Record<string, unknown> = {};
    for (let n = 1; n <= 7; n++) {
      const id = `post000${n}`;
      files[`content/posts/${id}.json`] = post(
        id,
        `p${n}`,
        `文章 ${n}`,
        `2026-0${n}-01T00:00:00Z`,
        n % 2 ? ["Go"] : [],
      );
    }
    const { posts } = await setup(files);
    const first = await posts.list({ limit: 3 });
    expect(first.total).toBe(7);
    expect(first.items.map((p) => p.id)).toEqual(["post0007", "post0006", "post0005"]);
    const second = await posts.list({ limit: 3, offset: 3 });
    expect(second.items.map((p) => p.id)).toEqual(["post0004", "post0003", "post0002"]);
    expect((await posts.list({ q: "go" })).total).toBe(4);
    expect((await posts.list({ q: "文章 3" })).items.map((p) => p.id)).toEqual(["post0003"]);

    const { id } = await posts.create();
    expect((await posts.list({ status: "draft" })).items.map((p) => p.id)).toEqual([id]);
    expect((await posts.list({ status: "published" })).total).toBe(7);
  });

  test("tags count posts and drafts once each, merged by slug, most used first", async () => {
    const { posts } = await setup({
      "content/posts/post0001.json": post("post0001", "a", "A", "2026-01-01T00:00:00Z", [
        "Go",
        "后端",
      ]),
      "content/posts/post0002.json": post("post0002", "b", "B", "2026-01-02T00:00:00Z", ["go"]),
      "content/posts/post0003.json": post("post0003", "c", "C", "2026-01-03T00:00:00Z", ["Rust"]),
    });
    // A new draft, and a draft of a published post: the draft's tags replace the post's.
    await posts.create({ tags: ["GO", "前端"] });
    const live = await posts.get("post0003");
    await posts.saveDraft("post0003", { ...live.post, tags: ["Rust", "后端"] }, null);

    expect(await posts.tags()).toEqual([
      { name: "GO", posts: 3 },
      { name: "后端", posts: 2 },
      { name: "Rust", posts: 1 },
      { name: "前端", posts: 1 },
    ]);
  });

  test("each file version is read from the store once", async () => {
    const studio = await setup({
      "content/posts/post0001.json": post("post0001", "a", "A", "2026-01-01T00:00:00Z"),
      "content/posts/post0002.json": post("post0002", "b", "B", "2026-01-02T00:00:00Z"),
    });
    const loads: string[] = [];
    const load = studio.store.load.bind(studio.store);
    studio.store.load = (stored) => {
      loads.push(stored.path);
      return load(stored);
    };
    await studio.posts.list();
    await studio.posts.list();
    expect(loads).toHaveLength(2);
    // An outside edit changes the sha: only that file is read again.
    await Bun.write(
      join(root, "content/posts/post0002.json"),
      JSON.stringify(post("post0002", "b", "B 改", "2026-01-03T00:00:00Z")),
    );
    expect((await studio.posts.list()).items[0]?.title).toBe("B 改");
    expect(loads).toEqual([
      "content/posts/post0001.json",
      "content/posts/post0002.json",
      "content/posts/post0002.json",
    ]);
    // A deleted file disappears from the list.
    await Bun.file(join(root, "content/posts/post0001.json")).delete();
    expect((await studio.posts.list()).items.map((p) => p.id)).toEqual(["post0002"]);
  });
});

describe("creating and editing posts by field", () => {
  test("a new post starts with the fields given; an edit changes only those it names", async () => {
    const { posts } = await setup();
    const created = await posts.create({ title: "Hi", tags: ["a"], doc: doc("body") });
    expect((await posts.get(created.id)).post).toMatchObject({
      title: "Hi",
      slug: created.id,
      tags: ["a"],
      doc: doc("body"),
    });
    // Undefined is "not given", never "clear it".
    const updatedAt = await posts.update(
      created.id,
      { summary: "short", title: undefined },
      created.updatedAt,
    );
    const after = await posts.get(created.id);
    expect(after.post).toMatchObject({ title: "Hi", summary: "short", doc: doc("body") });
    expect(after.draftUpdatedAt).toBe(updatedAt);
  });

  test("an edit from a stale read is refused, and a published post gets a draft", async () => {
    const { posts } = await setup({
      "content/posts/post0001.json": post("post0001", "one", "One", "2026-01-01T00:00:00Z"),
    });
    const { draftUpdatedAt } = await posts.get("post0001");
    expect(draftUpdatedAt).toBeNull();
    const first = await posts.update("post0001", { title: "One, again" }, null);
    expect((await posts.get("post0001")).status).toBe("changed");
    await expect(posts.update("post0001", { title: "lost" }, null)).rejects.toMatchObject({
      code: ErrorCode.DRAFT_CONFLICT,
    });
    await posts.update("post0001", { title: "One, third" }, first);
    expect((await posts.get("post0001")).post.title).toBe("One, third");
    await expect(posts.update("nopepost", { title: "x" }, null)).rejects.toMatchObject({
      code: ErrorCode.POST_NOT_FOUND,
    });
  });
});

describe("post drafts read only what they need", () => {
  test("saving a draft the editor already has is one guarded write, reading nothing first", async () => {
    const studio = await setup();
    const { posts, drafts } = studio;
    const { id } = await posts.create();
    const { post, draftUpdatedAt } = await posts.get(id);
    const reads: string[] = [];
    const get = drafts.get.bind(drafts);
    const exists = drafts.exists.bind(drafts);
    drafts.get = (key) => {
      reads.push(`get ${key}`);
      return get(key);
    };
    drafts.exists = (key) => {
      reads.push(`exists ${key}`);
      return exists(key);
    };
    const saved = await posts.saveDraft(id, { ...post, title: "Again" }, draftUpdatedAt);
    expect(reads).toEqual([]);
    expect(saved).toBeGreaterThan(draftUpdatedAt ?? 0);
    expect((await posts.get(id)).post.title).toBe("Again");
  });

  test("a stale editor that never saw the draft gets a conflict, not a second draft", async () => {
    const { posts } = await setup();
    const { id } = await posts.create();
    const { post } = await posts.get(id);
    await expect(posts.saveDraft(id, post, null)).rejects.toMatchObject({
      code: ErrorCode.DRAFT_CONFLICT,
    });
    await expect(posts.saveDraft("nope", { ...post, id: "nope" }, null)).rejects.toMatchObject({
      code: ErrorCode.POST_NOT_FOUND,
    });
  });

  test("listings read drafts without their documents", async () => {
    const { posts, drafts } = await setup();
    const { id } = await posts.create({ title: "Draft" });
    const record = await drafts.get(`post:${id}`);
    const [listed] = await drafts.summaries("post:");
    // A document no editor saves: a listing does not even look at it.
    await drafts.put(`post:${id}`, {
      data: { ...(record?.data as object), doc: "not a document" },
      summary: listed?.summary ?? null,
    });
    expect((await posts.list()).items.map((item) => item.title)).toEqual(["Draft"]);
    expect(await posts.categoryCounts()).toMatchObject({ uncategorized: 1, total: 1 });
  });
});
