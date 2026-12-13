/**
 * A small in-memory GitHub for tests: the REST endpoints `GitHubStore` uses (trees by ref, the
 * Contents API for reads and writes, blobs, the Git Data API for multi-file commits, commit
 * history, Actions runs), with ETags and 304s like the real API, and a log of every request so
 * tests can count them.
 */
import { blobSha } from "./platform/content/types";

interface Commit {
  readonly tree: ReadonlyMap<string, string>;
  readonly parent: string | null;
  readonly message: string;
}

export interface LoggedRequest {
  readonly method: string;
  /** The path after `/repos/<owner>/<repo>`, with its query. */
  readonly path: string;
  readonly status: number;
}

export interface FakeGitHub {
  readonly fetcher: (input: string, init?: RequestInit) => Promise<Response>;
  readonly requests: LoggedRequest[];
  /** The head commit of `main`. */
  head(): string;
  /** Commits on `main` from outside the studio, e.g. a code push or a hand edit. */
  push(path: string, content: string | null, message?: string): void;
  /** Files above this many bytes come back from the Contents API without content. */
  largeFileBytes: number;
  /** Runs just before a branch update through the Git Data API, e.g. to push in between. */
  beforeRefUpdate: (() => void) | null;
}

export function fakeGitHub(files: Record<string, string>, repo = "me/blog"): FakeGitHub {
  const blobs = new Map<string, string>();
  const commits = new Map<string, Commit>();
  /** Trees by id: each commit's under `t<commit>`, and those made through the API. */
  const trees = new Map<string, ReadonlyMap<string, string>>();
  let counter = 0;
  const newId = () => (++counter).toString(16).padStart(40, "0");
  const addBlob = (content: string) => {
    const sha = blobSha(content);
    blobs.set(sha, content);
    return sha;
  };

  const initial = new Map<string, string>();
  for (const [path, content] of Object.entries(files)) initial.set(path, addBlob(content));
  const addCommit = (commit: Commit) => {
    const sha = newId();
    commits.set(sha, commit);
    trees.set(`t${sha}`, commit.tree);
    return sha;
  };
  let head = addCommit({ tree: initial, parent: null, message: "init" });

  const commitChange = (path: string, content: string | null, message: string) => {
    const tree = new Map(commits.get(head)?.tree);
    if (content === null) tree.delete(path);
    else tree.set(path, addBlob(content));
    head = addCommit({ tree, parent: head, message });
    return head;
  };

  const resolve = (ref: string | null) => commits.get(ref === "main" || !ref ? head : ref);
  const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

  const fake: FakeGitHub = {
    requests: [],
    head: () => head,
    push: (path, content, message = "outside change") => {
      commitChange(path, content, message);
    },
    largeFileBytes: 1024 * 1024,
    beforeRefUpdate: null,
    fetcher: async (input, init = {}) => {
      const url = new URL(input);
      const path = decodeURIComponent(url.pathname.replace(`/repos/${repo}`, ""));
      const method = init.method ?? "GET";
      const headers = new Headers(init.headers);
      const body = init.body ? JSON.parse(String(init.body)) : null;
      const reply = (status: number, data?: unknown): Response => {
        fake.requests.push({ method, path: `${path}${url.search}`, status });
        if (data === undefined) return new Response(null, { status });
        const text = JSON.stringify(data);
        if (method === "GET" && status === 200) {
          const etag = `"${blobSha(text)}"`;
          if (headers.get("if-none-match") === etag) {
            fake.requests[fake.requests.length - 1] = {
              method,
              path: `${path}${url.search}`,
              status: 304,
            };
            return new Response(null, { status: 304 });
          }
          return new Response(text, { status, headers: { etag } });
        }
        return new Response(text, { status });
      };
      // GitHub's API refuses requests without a User-Agent; the Workers runtime sends none.
      if (!headers.get("user-agent")) return reply(403, { message: "missing User-Agent" });

      if (method === "GET" && path.startsWith("/git/trees/")) {
        const ref = path.slice("/git/trees/".length);
        const commitSha = ref === "main" ? head : ref;
        const commit = commits.get(commitSha);
        if (!commit) return reply(404, { message: "Not Found" });
        return reply(200, {
          sha: `t${commitSha}`,
          truncated: false,
          tree: [...commit.tree].map(([p, sha]) => ({ path: p, type: "blob", sha })),
        });
      }
      if (method === "GET" && path === "/git/ref/heads/main") {
        return reply(200, { object: { sha: head } });
      }
      if (method === "POST" && path === "/git/trees") {
        const base = trees.get(body.base_tree);
        if (!base) return reply(422, { message: "base_tree not found" });
        const tree = new Map(base);
        for (const entry of body.tree as { path: string; sha?: null; content?: string }[]) {
          if (entry.content === undefined) tree.delete(entry.path);
          else tree.set(entry.path, addBlob(entry.content));
        }
        const id = `t${newId()}`;
        trees.set(id, tree);
        return reply(201, { sha: id });
      }
      if (method === "POST" && path === "/git/commits") {
        const tree = trees.get(body.tree);
        if (!tree) return reply(422, { message: "tree not found" });
        const sha = addCommit({ tree, parent: body.parents[0] ?? null, message: body.message });
        return reply(201, { sha });
      }
      if (method === "PATCH" && path === "/git/refs/heads/main") {
        fake.beforeRefUpdate?.();
        fake.beforeRefUpdate = null;
        if (commits.get(body.sha)?.parent !== head) {
          return reply(422, { message: "Update is not a fast forward" });
        }
        head = body.sha;
        return reply(200, { object: { sha: head } });
      }
      if (method === "GET" && path.startsWith("/git/blobs/")) {
        const content = blobs.get(path.slice("/git/blobs/".length));
        return content === undefined
          ? reply(404, { message: "Not Found" })
          : reply(200, { encoding: "base64", content: base64(content) });
      }
      if (path.startsWith("/contents/")) {
        const file = path.slice("/contents/".length);
        if (method === "GET") {
          const sha = resolve(url.searchParams.get("ref"))?.tree.get(file);
          const content = sha ? blobs.get(sha) : undefined;
          if (!sha || content === undefined) return reply(404, { message: "Not Found" });
          const large = content.length > fake.largeFileBytes;
          return reply(200, {
            type: "file",
            sha,
            encoding: large ? "none" : "base64",
            content: large ? "" : base64(content),
          });
        }
        const current = commits.get(head)?.tree.get(file);
        if (method === "PUT") {
          if (body.sha === undefined && current)
            return reply(422, { message: '"sha" wasn\'t supplied' });
          if (body.sha !== undefined && body.sha !== current)
            return reply(409, { message: "conflict" });
          const content = Buffer.from(body.content, "base64").toString("utf8");
          const commit = commitChange(file, content, body.message);
          return reply(current ? 200 : 201, {
            content: { sha: blobSha(content) },
            commit: { sha: commit },
          });
        }
        if (method === "DELETE") {
          if (!current) return reply(404, { message: "Not Found" });
          if (body.sha !== current) return reply(409, { message: "conflict" });
          return reply(200, {
            content: null,
            commit: { sha: commitChange(file, null, body.message) },
          });
        }
      }
      if (method === "GET" && path === "/commits") {
        const target = url.searchParams.get("path") ?? "";
        const list = [];
        for (let sha: string | null = head; sha; sha = commits.get(sha)?.parent ?? null) {
          const commit = commits.get(sha);
          const parent = commit?.parent ? commits.get(commit.parent) : undefined;
          if (commit?.tree.get(target) !== parent?.tree.get(target)) {
            list.push({
              sha,
              commit: { message: commit?.message, committer: { date: "2026-12-06T00:00:00Z" } },
            });
          }
        }
        return reply(200, list);
      }
      if (method === "GET" && path === "/actions/runs") {
        return reply(200, {
          workflow_runs: [
            {
              status: "completed",
              conclusion: "success",
              html_url: "https://x",
              updated_at: "t",
              head_sha: head,
            },
          ],
        });
      }
      return reply(500, { message: `unhandled ${method} ${path}` });
    },
  };
  return fake;
}
