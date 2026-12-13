import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { CONTENT_FORMAT } from "@blog/content";
import type { Doc } from "@blog/document";
import { createStudio, doc, tempRepo } from "../testing";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const ref = (id: string): Doc => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "postRef", attrs: { id } }] }],
});

const post = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  slug: id,
  title: `T ${id}`,
  publishedAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  doc: doc(id),
  ...extra,
});

const tech = { id: "techcat1", slug: "tech", name: "技术" };
const life = { id: "lifecat1", slug: "life", name: "生活", private: true };

async function setup(files: Record<string, unknown> = {}) {
  root = await tempRepo({
    // At the current format: recording it would be a commit of its own.
    "content/format.json": { format: CONTENT_FORMAT },
    "content/categories.json": [tech, life],
    "content/posts/post0001.json": post("post0001", { category: "techcat1" }),
    "content/posts/post0002.json": post("post0002", { doc: ref("post0001") }),
    ...files,
  });
  return createStudio(root);
}

const read = async (path: string) => JSON.parse(await Bun.file(join(root, path)).text());
const commits = async () => (await Bun.$`git -C ${root} log --format=%s`.text()).trim().split("\n");

describe("organizing posts into categories", () => {
  test("a new category and posts moved into it: one commit; drafts only change the table", async () => {
    const { organize, posts } = await setup();
    const { id: draft, updatedAt } = await posts.create({ title: "Draft" });
    const before = (await commits()).length;

    const result = await organize.apply(
      [
        {
          type: "createCategory",
          id: "gocat001",
          name: "Go",
          slug: "go",
          parent: "techcat1",
          index: 0,
        },
        { type: "movePosts", ids: ["post0002", draft], category: "gocat001" },
      ],
      { confirmVisibility: false },
    );
    expect(result.status).toBe("applied");
    expect(await commits()).toHaveLength(before + 1);
    expect((await read("content/categories.json")).map((c: { id: string }) => c.id)).toEqual([
      "techcat1",
      "gocat001",
      "lifecat1",
    ]);
    expect((await read("content/posts/post0002.json")).category).toBe("gocat001");
    // The draft itself is untouched, so an editor that has it open saves on without conflict.
    const detail = await posts.get(draft);
    expect(detail).toMatchObject({ category: "gocat001", draftUpdatedAt: updatedAt });
    await posts.saveDraft(draft, { ...detail.post, title: "Still mine" }, updatedAt);
    expect((await posts.get(draft)).category).toBe("gocat001");

    // Listing by category takes in subcategories; counts are per category itself.
    const inTech = await posts.list({ category: "techcat1" });
    expect(inTech.items.map((p) => p.id).sort()).toEqual([draft, "post0001", "post0002"].sort());
    expect((await posts.list({ category: "none" })).total).toBe(0);
    expect(await organize.overview()).toMatchObject({
      counts: { techcat1: 1, gocat001: 2 },
      uncategorized: 0,
      total: 3,
    });
  });

  test("a batch is all or nothing: a cycle or a category that still holds posts is refused", async () => {
    const { organize } = await setup();
    const sha = (await Bun.file(join(root, "content/categories.json")).text()).length;
    await expect(
      organize.apply(
        [
          { type: "updateCategory", id: "techcat1", name: "改了" },
          { type: "moveCategory", id: "techcat1", parent: "techcat1", index: 0 },
        ],
        { confirmVisibility: true },
      ),
    ).rejects.toThrow("inside itself");
    await expect(
      organize.apply([{ type: "deleteCategory", id: "techcat1" }], { confirmVisibility: true }),
    ).rejects.toThrow("分类“技术”里还有 1 篇文章");
    expect((await Bun.file(join(root, "content/categories.json")).text()).length).toBe(sha);

    // Deleting an empty category moves its subcategories up to its parent.
    await organize.apply(
      [
        {
          type: "createCategory",
          id: "midcat01",
          name: "中间",
          slug: "mid",
          parent: null,
          index: 0,
        },
        { type: "moveCategory", id: "lifecat1", parent: "midcat01", index: 0 },
      ],
      { confirmVisibility: true },
    );
    expect((await read("content/categories.json"))[0]).toMatchObject({ id: "midcat01" });
    await organize.apply([{ type: "deleteCategory", id: "midcat01" }], { confirmVisibility: true });
    expect(await read("content/categories.json")).toEqual([
      { ...life, parent: null },
      { ...tech, parent: null, private: false },
    ]);
  });

  test("taking published posts off the site needs confirming, with what references them", async () => {
    const { organize } = await setup();
    const moved = await organize.apply(
      [{ type: "movePosts", ids: ["post0001"], category: "lifecat1" }],
      { confirmVisibility: false },
    );
    expect(moved).toEqual({
      status: "confirm",
      impact: {
        hidden: [{ id: "post0001", title: "T post0001" }],
        shown: [],
        referencing: [{ id: "post0002", title: "T post0002" }],
      },
    });
    expect((await read("content/posts/post0001.json")).category).toBe("techcat1");

    // Making the category itself private hides what is in it, the same way.
    const privateTech = await organize.apply(
      [{ type: "updateCategory", id: "techcat1", private: true }],
      { confirmVisibility: false },
    );
    expect(privateTech.status).toBe("confirm");
    await organize.apply([{ type: "updateCategory", id: "techcat1", private: true }], {
      confirmVisibility: true,
    });
    expect((await read("content/categories.json"))[0].private).toBe(true);
    // The parent decides: a public category under a private one hides its posts too.
    const shown = await organize.apply(
      [{ type: "updateCategory", id: "techcat1", private: false }],
      { confirmVisibility: false },
    );
    expect(shown).toMatchObject({ status: "confirm", impact: { shown: [{ id: "post0001" }] } });
  });
  test("a subcategory's own privacy under a private one waits until that one turns public", async () => {
    const { organize } = await setup({
      "content/categories.json": [
        tech,
        life,
        { id: "diary001", slug: "diary", name: "日记", parent: "lifecat1" },
        { id: "notes001", slug: "notes", name: "札记", parent: "lifecat1" },
      ],
      "content/posts/post0003.json": post("post0003", { category: "diary001" }),
      "content/posts/post0004.json": post("post0004", { category: "notes001" }),
    });
    // Already private through its parent: nothing on the site changes, nothing to confirm.
    const own = await organize.apply([{ type: "updateCategory", id: "diary001", private: true }], {
      confirmVisibility: false,
    });
    expect(own.status).toBe("applied");
    const opened = await organize.apply(
      [{ type: "updateCategory", id: "lifecat1", private: false }],
      { confirmVisibility: false },
    );
    expect(opened).toMatchObject({
      status: "confirm",
      impact: { shown: [{ id: "post0004" }], hidden: [] },
    });
  });
});

describe("posts and their categories", () => {
  test("publishing keeps the category; unpublishing keeps it with the draft", async () => {
    const { posts } = await setup();
    const { id } = await posts.create({ title: "New", slug: "new" }, "techcat1");
    await posts.publish(id);
    expect((await read(`content/posts/${id}.json`)).category).toBe("techcat1");
    const { post: draft } = await posts.get(id);
    await posts.saveDraft(id, { ...draft, title: "Edited" }, null);
    await posts.publish(id);
    expect((await read(`content/posts/${id}.json`)).category).toBe("techcat1");
    await posts.unpublish(id);
    expect((await posts.get(id)).category).toBe("techcat1");
    await posts.publish(id);
    expect((await read(`content/posts/${id}.json`)).category).toBe("techcat1");
    await expect(posts.create({}, "nowhere1")).rejects.toThrow("分类不存在");
  });

  test("only private content may reference a private post", async () => {
    const { posts, notes } = await setup({
      "content/posts/post0003.json": post("post0003", { category: "lifecat1" }),
    });
    const { id: open } = await posts.create({ title: "Open", slug: "open", doc: ref("post0003") });
    await expect(posts.publish(open)).rejects.toThrow("公开的内容不能引用私密文章");
    await expect(notes.create({ doc: ref("post0003"), tags: [] })).rejects.toThrow("私密文章");
    const { id: hidden } = await posts.create(
      { title: "Hidden", slug: "hidden", doc: ref("post0003") },
      "lifecat1",
    );
    await posts.publish(hidden);
    expect((await posts.get(hidden)).private).toBe(true);
  });
});
