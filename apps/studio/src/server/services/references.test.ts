import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import type { Doc } from "@blog/document";
import { ErrorCode } from "../domain/errors";
import { createStudio, doc, tempRepo } from "../testing";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const withRefs = (text: string, ...ids: string[]): Doc => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text }, ...ids.map((id) => ({ type: "postRef", attrs: { id } }))],
    },
  ],
});

const post = (id: string, title: string, publishedAt: string, body: Doc = doc(title)) => ({
  id,
  slug: id,
  title,
  tags: id === "post0002" ? ["Go"] : [],
  publishedAt,
  updatedAt: publishedAt,
  doc: body,
});

async function setup() {
  root = await tempRepo({
    "content/posts/post0001.json": post("post0001", "Old one", "2026-01-01T00:00:00Z"),
    "content/posts/post0002.json": post(
      "post0002",
      "Newer one",
      "2026-02-01T00:00:00Z",
      withRefs("see ", "post0001", "post0002"),
    ),
    "content/notes/2026/03/note0001.json": {
      id: "note0001",
      createdAt: "2026-03-01T00:00:00Z",
      tags: [],
      doc: withRefs("a note about ", "post0001"),
    },
  });
  return createStudio(root);
}

describe("references", () => {
  test("search lists published posts only, newest first, with their published titles", async () => {
    const { posts, references } = await setup();
    const { id: draft } = await posts.create();
    const { post: draftPost, draftUpdatedAt } = await posts.get(draft);
    await posts.saveDraft(draft, { ...draftPost, title: "Old draft" }, draftUpdatedAt);
    // An unpublished edit of a published post does not change what references show.
    await posts.saveDraft(
      "post0001",
      { ...(await posts.get("post0001")).post, title: "Edit" },
      null,
    );

    expect((await references.search()).map((item) => item.id)).toEqual(["post0002", "post0001"]);
    expect(await references.search("old")).toEqual([
      {
        id: "post0001",
        slug: "post0001",
        title: "Old one",
        publishedAt: "2026-01-01T00:00:00Z",
        private: false,
      },
    ]);
    expect((await references.search("go")).map((item) => item.id)).toEqual(["post0002"]);
    expect(await references.search("", 1)).toHaveLength(1);
  });

  test("resolve gives the published title, or null for drafts and unknown ids", async () => {
    const { posts, references } = await setup();
    const { id: draft } = await posts.create();
    expect(await references.resolve(["post0001", draft, "missing00", "post0001"])).toEqual([
      { id: "post0001", title: "Old one", slug: "post0001" },
      { id: draft, title: null, slug: null },
      { id: "missing00", title: null, slug: null },
    ]);
  });

  test("backlinks come from posts and notes, newest first, never from the post itself", async () => {
    const { references } = await setup();
    expect(await references.backlinks("post0001")).toEqual([
      { kind: "note", id: "note0001", title: "a note about", date: "2026-03-01T00:00:00Z" },
      { kind: "post", id: "post0002", title: "Newer one", date: "2026-02-01T00:00:00Z" },
    ]);
    expect(await references.backlinks("post0002")).toEqual([]);
  });

  test("published content may reference published posts and itself, nothing else", async () => {
    const { posts, notes, about } = await setup();
    const { id: draft } = await posts.create();
    const { id } = await posts.create();
    const detail = await posts.get(id);
    const save = (body: Doc, at: number | null) =>
      posts.saveDraft(id, { ...detail.post, title: "T", slug: "t", doc: body }, at);

    let at = await save(withRefs("x", draft), detail.draftUpdatedAt);
    await expect(posts.publish(id)).rejects.toMatchObject({
      code: ErrorCode.UNPUBLISHED_REFERENCE,
    });
    at = await save(withRefs("x", "missing00"), at);
    await expect(posts.publish(id)).rejects.toThrow("missing00");
    await save(withRefs("x", "post0001", id), at);
    await posts.publish(id);

    await expect(notes.create({ doc: withRefs("x", draft), tags: [] })).rejects.toMatchObject({
      code: ErrorCode.UNPUBLISHED_REFERENCE,
    });
    await expect(
      notes.update("note0001", { doc: withRefs("x", draft), tags: [] }),
    ).rejects.toMatchObject({ code: ErrorCode.UNPUBLISHED_REFERENCE });
    await notes.create({ doc: withRefs("x", "post0001"), tags: [] });

    await about.saveDraft(withRefs("x", draft), (await about.get()).draftUpdatedAt);
    await expect(about.publish()).rejects.toMatchObject({ code: ErrorCode.UNPUBLISHED_REFERENCE });
  });
});
