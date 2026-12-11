/**
 * How many GitHub requests the studio's main operations make (Design 04): a budget, so that a
 * change that brings back repeated tree or file reads fails here instead of making the studio
 * slow on GitHub.
 */
import { describe, expect, test } from "bun:test";
import { CONTENT_FORMAT, FORMAT_FILE, serialize } from "@blog/content";
import { fakeGitHub } from "./fake-github";
import { GitHubStore } from "./platform/content/github";
import { createStudio, doc, SITE } from "./testing";

function setup() {
  const gh = fakeGitHub({
    [FORMAT_FILE]: serialize({ format: CONTENT_FORMAT }),
    "content/site.json": serialize(SITE),
    "content/posts/post0001.json": serialize({
      id: "post0001",
      slug: "first",
      title: "First",
      publishedAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      doc: doc("first"),
    }),
  });
  const studio = createStudio("", {
    store: new GitHubStore("token", "me/blog", "main", gh.fetcher),
  });
  const count = async (run: () => Promise<unknown>) => {
    const before = gh.requests.length;
    await run();
    const made = gh.requests.slice(before);
    return { total: made.length, fresh: made.filter((r) => r.status !== 304).length };
  };
  return { studio, count };
}

describe("GitHub requests per operation", () => {
  test("a preview reads only the post list: 1 request, then only 304s", async () => {
    const { studio, count } = setup();
    // The first time, each post is also read once to fill the summary cache (one post here).
    expect(await count(() => studio.preview.render(doc("x")))).toEqual({ total: 2, fresh: 2 });
    expect(await count(() => studio.preview.render(doc("y")))).toEqual({ total: 1, fresh: 0 });
  });

  // The reads include content/format.json, checked before every write (Design 05).
  test("publishing a post takes at most 4 requests, one of them the write", async () => {
    const { studio, count } = setup();
    const { id } = await studio.posts.create();
    const { post, draftUpdatedAt } = await studio.posts.get(id);
    await studio.posts.saveDraft(id, { ...post, title: "New", slug: "new" }, draftUpdatedAt);
    const published = await count(() => studio.posts.publish(id));
    expect(published.total).toBeLessThanOrEqual(4);
    expect((await studio.posts.get(id)).status).toBe("published");
  });

  test("listing posts twice: the second time only revalidates", async () => {
    const { studio, count } = setup();
    expect((await count(() => studio.posts.list())).total).toBe(2);
    expect(await count(() => studio.posts.list())).toEqual({ total: 1, fresh: 0 });
  });
});
