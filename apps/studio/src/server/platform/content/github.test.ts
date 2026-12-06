import { describe, expect, test } from "bun:test";
import { GitHubStore } from "./github";
import { ContentConflictError } from "../../domain/errors";
import { blobSha } from "./types";

/**
 * A tiny in-memory GitHub: just the endpoints the store uses. Trees are flat path→sha maps,
 * which is enough because the store always asks for recursive trees.
 */
function fakeGitHub(files: Record<string, string>) {
  const blobs = new Map<string, string>();
  const trees = new Map<string, Map<string, string>>();
  const commits = new Map<string, { tree: string; parent: string | null; message: string }>();
  let counter = 0;
  const id = () => (++counter).toString(16).padStart(40, "0");
  const addTree = (entries: Map<string, string>) => {
    const sha = id();
    trees.set(sha, entries);
    return sha;
  };
  const initial = new Map<string, string>();
  for (const [path, content] of Object.entries(files)) {
    const sha = blobSha(content);
    blobs.set(sha, content);
    initial.set(path, sha);
  }
  const first = id();
  commits.set(first, { tree: addTree(initial), parent: null, message: "init" });
  const state = { head: first, moveOnNextPatch: false, patches: 0 };

  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

  const fetcher = async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const path = url.pathname.replace("/repos/me/blog", "");
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (method === "GET" && path === "/git/ref/heads/main")
      return json({ object: { sha: state.head } });
    if (method === "GET" && path.startsWith("/git/commits/")) {
      const commit = commits.get(path.split("/").pop() ?? "");
      return commit ? json({ tree: { sha: commit.tree } }) : json({}, 404);
    }
    if (method === "GET" && path.startsWith("/git/trees/")) {
      const tree = trees.get(path.split("/").pop() ?? "") ?? new Map();
      return json({
        truncated: false,
        tree: [...tree].map(([p, sha]) => ({ path: p, type: "blob", sha })),
      });
    }
    if (method === "GET" && path.startsWith("/git/blobs/")) {
      const content = blobs.get(path.split("/").pop() ?? "") ?? "";
      return json({ encoding: "base64", content: Buffer.from(content).toString("base64") });
    }
    if (method === "POST" && path === "/git/trees") {
      const entries = new Map(trees.get(body.base_tree));
      for (const entry of body.tree) {
        if (entry.sha === null) entries.delete(entry.path);
        else {
          const sha = blobSha(entry.content);
          blobs.set(sha, entry.content);
          entries.set(entry.path, sha);
        }
      }
      return json({ sha: addTree(entries) }, 201);
    }
    if (method === "POST" && path === "/git/commits") {
      const sha = id();
      commits.set(sha, { tree: body.tree, parent: body.parents[0], message: body.message });
      return json({ sha }, 201);
    }
    if (method === "PATCH" && path === "/git/refs/heads/main") {
      state.patches++;
      if (state.moveOnNextPatch) {
        // Someone pushed code: the head moves to a commit that touches another file.
        state.moveOnNextPatch = false;
        const tree = new Map(trees.get(commits.get(state.head)?.tree ?? ""));
        const sha = blobSha("code");
        blobs.set(sha, "code");
        tree.set("apps/site/x.ts", sha);
        const moved = id();
        commits.set(moved, { tree: addTree(tree), parent: state.head, message: "code" });
        state.head = moved;
        return json({ message: "Update is not a fast forward" }, 422);
      }
      if (commits.get(body.sha)?.parent !== state.head) return json({}, 422);
      state.head = body.sha;
      return json({ object: { sha: body.sha } });
    }
    if (method === "GET" && path === "/commits") {
      const target = url.searchParams.get("path");
      const list = [];
      for (let sha: string | null = state.head; sha; sha = commits.get(sha)?.parent ?? null) {
        const commit = commits.get(sha);
        const parent = commit?.parent ? commits.get(commit.parent) : null;
        const now = trees.get(commit?.tree ?? "")?.get(target ?? "");
        const before = parent ? trees.get(parent.tree)?.get(target ?? "") : undefined;
        if (now !== before) {
          list.push({
            sha,
            commit: { message: commit?.message, committer: { date: "2026-12-06T00:00:00Z" } },
          });
        }
      }
      return json(list);
    }
    if (method === "GET" && path === "/actions/runs") {
      return json({
        workflow_runs: [
          {
            status: "completed",
            conclusion: "success",
            html_url: "https://x",
            updated_at: "t",
            head_sha: state.head,
          },
        ],
      });
    }
    return json({ message: `unhandled ${method} ${path}` }, 500);
  };
  return { fetcher, state, blobs };
}

describe("GitHubStore", () => {
  test("lists, reads and commits through the Git Data API", async () => {
    const gh = fakeGitHub({
      "content/site.json": "{}\n",
      "content/posts/a.json": '{"a":1}\n',
      "README.md": "x",
    });
    const store = new GitHubStore("token", "me/blog", "main", gh.fetcher);
    const files = await store.list("content/posts");
    expect(files.map((f) => f.path)).toEqual(["content/posts/a.json"]);
    expect(await store.load(files[0] ?? { path: "", sha: "" })).toBe('{"a":1}\n');
    expect((await store.read("content/posts/a.json"))?.sha).toBe(blobSha('{"a":1}\n'));
    expect(await store.read("content/posts/missing.json")).toBeNull();

    const commit = await store.commit(
      "content: publish",
      [
        { path: "content/posts/b.json", content: '{"b":1}\n' },
        { path: "content/posts/a.json", content: null },
      ],
      { "content/posts/b.json": null, "content/posts/a.json": blobSha('{"a":1}\n') },
    );
    expect(commit).toBe(gh.state.head);
    expect((await store.list("content/posts")).map((f) => f.path)).toEqual([
      "content/posts/b.json",
    ]);

    const history = await store.history("content/posts/b.json");
    expect(history.map((h) => h.message)).toEqual(["content: publish"]);
    expect(await store.readAt("content/posts/b.json", commit)).toBe('{"b":1}\n');
    expect((await store.deployStatus())?.state).toBe("success");
  });

  test("conflicting content is rejected before anything is written", async () => {
    const gh = fakeGitHub({ "content/posts/a.json": "theirs\n" });
    const store = new GitHubStore("token", "me/blog", "main", gh.fetcher);
    const head = gh.state.head;
    await expect(
      store.commit("x", [{ path: "content/posts/a.json", content: "mine\n" }], {
        "content/posts/a.json": blobSha("old\n"),
      }),
    ).rejects.toBeInstanceOf(ContentConflictError);
    expect(gh.state.head).toBe(head);
  });

  test("a code push during publishing is absorbed by rebuilding on the new head", async () => {
    const gh = fakeGitHub({ "content/posts/a.json": "v1\n" });
    const store = new GitHubStore("token", "me/blog", "main", gh.fetcher);
    gh.state.moveOnNextPatch = true;
    await store.commit("x", [{ path: "content/posts/a.json", content: "v2\n" }], {
      "content/posts/a.json": blobSha("v1\n"),
    });
    expect(gh.state.patches).toBe(2);
    expect((await store.read("content/posts/a.json"))?.content).toBe("v2\n");
    expect((await store.read("apps/site/x.ts"))?.content).toBe("code");
  });
});
