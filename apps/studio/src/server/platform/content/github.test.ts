import { describe, expect, test } from "bun:test";
import { ContentConflictError } from "../../domain/errors";
import { fakeGitHub } from "../../fake-github";
import { CACHE_ENTRIES, GitHubStore } from "./github";
import { blobSha } from "./types";

const POST = "content/posts/a.json";

function setup(files: Record<string, string> = { [POST]: "v1\n", "README.md": "x" }) {
  const gh = fakeGitHub(files);
  const store = new GitHubStore("token", "me/blog", "main", gh.fetcher);
  const since = (from: number) => gh.requests.slice(from).map((r) => `${r.method} ${r.status}`);
  return { gh, store, since };
}

describe("GitHubStore", () => {
  test("reads are one request each", async () => {
    const { gh, store, since } = setup();
    expect(await store.list("content/posts")).toEqual([{ path: POST, sha: blobSha("v1\n") }]);
    expect(await store.read(POST)).toEqual({ content: "v1\n", sha: blobSha("v1\n") });
    expect(await store.read("content/posts/missing.json")).toBeNull();
    expect(await store.load({ path: POST, sha: blobSha("v1\n") })).toBe("v1\n");
    expect(since(0)).toEqual(["GET 200", "GET 200", "GET 404", "GET 200"]);
    expect((await store.deployStatus())?.state).toBe("success");
    expect(gh.requests).toHaveLength(5);
  });

  test("reads of a URL while it is being fetched share that request", async () => {
    const { gh, store } = setup();
    const [posts, all] = await Promise.all([store.list("content/posts"), store.list("content")]);
    expect(posts).toEqual(all);
    expect(gh.requests).toHaveLength(1);
    // Once it is done, the next read asks again.
    await store.list("content/posts");
    expect(gh.requests).toHaveLength(2);
  });

  test("repeated reads are conditional and served from the cache on 304", async () => {
    const { gh, store, since } = setup();
    await store.list("content/posts");
    await store.read(POST);
    const before = gh.requests.length;
    expect(await store.list("content/posts")).toHaveLength(1);
    expect((await store.read(POST))?.content).toBe("v1\n");
    expect(since(before)).toEqual(["GET 304", "GET 304"]);
    // A change made elsewhere is seen at once: the ETag no longer matches.
    gh.push(POST, "v2\n");
    expect((await store.read(POST))?.content).toBe("v2\n");
    expect(since(before + 2)).toEqual(["GET 200"]);
  });

  test("creates, updates and deletes a file with one commit each", async () => {
    const { gh, store, since } = setup();
    const before = gh.requests.length;
    const created = await store.commit(
      "content: add",
      { path: "content/posts/b.json", content: '{"b":"中文"}\n' },
      null,
    );
    expect(created).toBe(gh.head());
    expect(since(before)).toEqual(["PUT 201"]);
    expect((await store.read("content/posts/b.json"))?.content).toBe('{"b":"中文"}\n');

    await store.read(POST);
    await store.commit("content: edit", { path: POST, content: "v2\n" }, blobSha("v1\n"));
    // The write dropped the cached read: the next one fetches the new content.
    expect((await store.read(POST))?.content).toBe("v2\n");

    await store.commit("content: remove", { path: POST, content: null }, blobSha("v2\n"));
    expect(await store.read(POST)).toBeNull();

    const history = await store.history(POST);
    expect(history.map((h) => h.message)).toEqual(["content: remove", "content: edit", "init"]);
    expect(await store.readAt(POST, history[1]?.commit ?? "")).toBe("v2\n");
    expect(await store.readAt(POST, "not-a-sha")).toBeNull();
  });

  test("conflicts are refused without writing anything", async () => {
    const { gh, store } = setup();
    gh.push(POST, "theirs\n");
    const head = gh.head();
    const stale = blobSha("v1\n");
    await expect(store.commit("x", { path: POST, content: "mine\n" }, stale)).rejects.toBeInstanceOf(
      ContentConflictError,
    );
    await expect(store.commit("x", { path: POST, content: null }, stale)).rejects.toBeInstanceOf(
      ContentConflictError,
    );
    await expect(store.commit("x", { path: POST, content: "new\n" }, null)).rejects.toBeInstanceOf(
      ContentConflictError,
    );
    await expect(
      store.commit("x", { path: "content/posts/gone.json", content: null }, stale),
    ).rejects.toBeInstanceOf(ContentConflictError);
    expect(gh.head()).toBe(head);
  });

  test("a push to another file is not a conflict", async () => {
    const { gh, store } = setup();
    gh.push("apps/site/x.ts", "code");
    await store.commit("x", { path: POST, content: "v2\n" }, blobSha("v1\n"));
    expect((await store.read(POST))?.content).toBe("v2\n");
    expect((await store.read("apps/site/x.ts"))?.content).toBe("code");
  });

  test("several files in one commit: five requests, all or nothing", async () => {
    const { gh, store, since } = setup();
    const OTHER = "content/posts/b.json";
    const before = gh.requests.length;
    const sha = await store.commitMany("content: move", [
      { path: POST, content: "v2\n", expectedSha: blobSha("v1\n") },
      { path: OTHER, content: "new\n", expectedSha: null },
      { path: "README.md", content: null, expectedSha: blobSha("x") },
    ]);
    expect(sha).toBe(gh.head());
    expect(since(before)).toEqual(["GET 200", "GET 200", "POST 201", "POST 201", "PATCH 200"]);
    expect(await store.read(POST)).toMatchObject({ content: "v2\n" });
    expect(await store.read(OTHER)).toMatchObject({ content: "new\n" });
    expect(await store.read("README.md")).toBeNull();
    expect((await store.history(POST))[0]?.message).toBe("content: move");

    const head = gh.head();
    const stale = store.commitMany("content: stale", [
      { path: POST, content: "v3\n", expectedSha: blobSha("v2\n") },
      { path: OTHER, content: "v3\n", expectedSha: blobSha("old\n") },
    ]);
    await expect(stale).rejects.toEqual(new ContentConflictError([OTHER]));
    expect(gh.head()).toBe(head);
  });

  test("a branch that moves during a multi-file commit: it starts again on the new head", async () => {
    const { gh, store } = setup();
    gh.beforeRefUpdate = () => gh.push("README.md", "code push");
    await store.commitMany("content: move", [
      { path: POST, content: "v2\n", expectedSha: blobSha("v1\n") },
    ]);
    expect(await store.read(POST)).toMatchObject({ content: "v2\n" });
    expect(await store.read("README.md")).toMatchObject({ content: "code push" });
  });

  test("files over the Contents API's size limit are read as blobs", async () => {
    const { gh, store, since } = setup();
    gh.largeFileBytes = 2;
    const before = gh.requests.length;
    expect((await store.read(POST))?.content).toBe("v1\n");
    expect(since(before)).toEqual(["GET 200", "GET 200"]);
    expect(gh.requests.at(-1)?.path).toStartWith("/git/blobs/");
  });

  test("the cache keeps the most recently used responses", async () => {
    const files: Record<string, string> = {};
    for (let n = 0; n <= CACHE_ENTRIES; n++) files[`content/notes/n${n}.json`] = `${n}\n`;
    const { gh, store } = setup(files);
    for (let n = 0; n <= CACHE_ENTRIES; n++) await store.read(`content/notes/n${n}.json`);
    await store.read(`content/notes/n${CACHE_ENTRIES}.json`);
    expect(gh.requests.at(-1)?.status).toBe(304);
    // The first read was the least recently used: it was dropped.
    await store.read("content/notes/n0.json");
    expect(gh.requests.at(-1)?.status).toBe(200);
  });
});
