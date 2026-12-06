import { USER_AGENT } from "../user-agent";
import { ContentConflictError } from "../../domain/errors";
import { COMMIT_PATTERN, type DeployStatus, type Revision } from "../../domain/publishing";
import type { ContentStore, FileChange, StoredFile } from "./types";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Most GET responses kept for conditional requests; the least recently used go first. */
export const CACHE_ENTRIES = 500;

interface CachedResponse {
  readonly etag: string;
  readonly body: unknown;
}

interface ContentsFile {
  type: string;
  sha: string;
  /** "base64", or "none" for files over 1 MB, whose content must be read as a blob. */
  encoding: string;
  content: string;
}

/**
 * Content in a GitHub repository, through the REST API: no git and no clone on the server
 * (Design 04).
 *
 * - Reads are one request each, always conditional: every GET carries the ETag of the last
 *   response for that URL, and a 304 (which does not count against the rate limit) returns the
 *   cached body. Nothing is served without asking, so reads are never stale.
 * - Writes go through the Contents API: one PUT or DELETE makes one commit, and GitHub refuses it
 *   when the file's blob sha is not the one the caller read. That is reported as a conflict, not
 *   retried. A branch that moved for other reasons (a code push) is fine.
 */
export class GitHubStore implements ContentStore {
  private readonly api: string;
  private readonly cache = new Map<string, CachedResponse>();

  constructor(
    private readonly token: string,
    readonly repo: string,
    private readonly branch = "main",
    // A wrapper, not `fetch` itself: Workers refuse `fetch` called as a method of another object.
    private readonly fetcher: Fetch = (input, init) => fetch(input, init),
  ) {
    this.api = `https://api.github.com/repos/${repo}`;
  }

  async list(dir: string): Promise<StoredFile[]> {
    const tree = await this.get<{ tree: { path: string; type: string; sha: string }[]; truncated: boolean }>(
      `/git/trees/${encodeURIComponent(this.branch)}?recursive=1`,
    );
    if (!tree) throw new Error(`Branch ${this.branch} not found in ${this.repo}`);
    if (tree.truncated) throw new Error("Repository tree too large for one request");
    const prefix = `${dir.replace(/\/$/, "")}/`;
    return tree.tree
      .filter((e) => e.type === "blob" && e.path.startsWith(prefix) && e.path.endsWith(".json"))
      .map((e) => ({ path: e.path, sha: e.sha }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async read(path: string): Promise<{ content: string; sha: string } | null> {
    const file = await this.contents(path, this.branch);
    return file ? { content: await this.text(file), sha: file.sha } : null;
  }

  async load(file: StoredFile): Promise<string> {
    return this.blob(file.sha);
  }

  async commit(message: string, change: FileChange, expectedSha: string | null): Promise<string> {
    const url = `/contents/${encodePath(change.path)}`;
    let response: Response;
    if (change.content === null) {
      if (expectedSha === null) throw new Error(`Deleting ${change.path} needs its blob sha`);
      response = await this.send("DELETE", url, { message, sha: expectedSha, branch: this.branch });
    } else {
      response = await this.send("PUT", url, {
        message,
        content: Buffer.from(change.content, "utf8").toString("base64"),
        branch: this.branch,
        ...(expectedSha === null ? {} : { sha: expectedSha }),
      });
    }
    // 409: the sha is not the file's; 404: the file is gone; 422 on create: it already exists.
    const conflict =
      response.status === 409 ||
      response.status === 404 ||
      (response.status === 422 && expectedSha === null);
    if (conflict) throw new ContentConflictError([change.path]);
    if (!response.ok) throw await GitHubError.from(response, `${change.content === null ? "DELETE" : "PUT"} ${url}`);
    this.forget(url);
    const result = (await response.json()) as { commit: { sha: string } };
    return result.commit.sha;
  }

  async history(path: string): Promise<Revision[]> {
    const commits =
      (await this.get<{ sha: string; commit: { message: string; committer: { date: string } } }[]>(
        `/commits?sha=${encodeURIComponent(this.branch)}&path=${encodeURIComponent(path)}&per_page=50`,
      )) ?? [];
    return commits.map((c) => ({
      commit: c.sha,
      message: c.commit.message.split("\n")[0] ?? "",
      date: c.commit.committer.date,
    }));
  }

  async readAt(path: string, commit: string): Promise<string | null> {
    if (!COMMIT_PATTERN.test(commit)) return null;
    const file = await this.contents(path, commit);
    return file ? this.text(file) : null;
  }

  async deployStatus(): Promise<DeployStatus | null> {
    const runs = await this.get<{
      workflow_runs: {
        status: string;
        conclusion: string | null;
        html_url: string;
        updated_at: string;
        head_sha: string;
      }[];
    }>(`/actions/runs?branch=${encodeURIComponent(this.branch)}&per_page=1`);
    const run = runs?.workflow_runs[0];
    if (!run) return null;
    const state =
      run.status === "completed"
        ? run.conclusion === "success"
          ? "success"
          : "failure"
        : run.status === "queued" || run.status === "waiting" || run.status === "pending"
          ? "queued"
          : run.status === "in_progress"
            ? "running"
            : "unknown";
    return { state, url: run.html_url, updatedAt: run.updated_at, commit: run.head_sha };
  }

  // --- requests -----------------------------------------------------------------------------

  /** A file at a ref (branch or commit), or null when it does not exist there. */
  private async contents(path: string, ref: string): Promise<ContentsFile | null> {
    const file = await this.get<ContentsFile | unknown[]>(
      `/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`,
    );
    // A directory lists its entries: not a content file.
    if (!file || Array.isArray(file) || file.type !== "file") return null;
    return file;
  }

  private async text(file: ContentsFile): Promise<string> {
    return file.encoding === "base64" ? decode(file.content) : this.blob(file.sha);
  }

  private async blob(sha: string): Promise<string> {
    const blob = await this.get<{ content: string }>(`/git/blobs/${sha}`);
    if (!blob) throw new Error(`Blob ${sha} not found in ${this.repo}`);
    return decode(blob.content);
  }

  /** A conditional GET through the cache; null for 404. */
  private async get<T>(path: string): Promise<T | null> {
    const cached = this.cache.get(path);
    const response = await this.fetcher(`${this.api}${path}`, {
      headers: this.headers(cached ? { "If-None-Match": cached.etag } : {}),
    });
    if (response.status === 304 && cached) {
      // Most recently used goes to the end of the map.
      this.cache.delete(path);
      this.cache.set(path, cached);
      return cached.body as T;
    }
    if (response.status === 404) {
      this.cache.delete(path);
      return null;
    }
    if (!response.ok) throw await GitHubError.from(response, `GET ${path}`);
    const body = (await response.json()) as T;
    const etag = response.headers.get("etag");
    if (etag) this.remember(path, { etag, body });
    return body;
  }

  private remember(path: string, entry: CachedResponse): void {
    this.cache.delete(path);
    this.cache.set(path, entry);
    for (const oldest of this.cache.keys()) {
      if (this.cache.size <= CACHE_ENTRIES) break;
      this.cache.delete(oldest);
    }
  }

  /** Drops the cached reads of a file after writing it (every ref, so also old commits). */
  private forget(contentsPath: string): void {
    for (const key of this.cache.keys()) {
      if (key.startsWith(`${contentsPath}?`)) this.cache.delete(key);
    }
  }

  private send(method: "PUT" | "DELETE", path: string, body: unknown): Promise<Response> {
    return this.fetcher(`${this.api}${path}`, {
      method,
      headers: this.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
  }

  private headers(extra: Record<string, string>): Record<string, string> {
    return {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${this.token}`,
      "User-Agent": USER_AGENT,
      "X-GitHub-Api-Version": "2022-11-28",
      ...extra,
    };
  }
}

/** Path segments escaped for a URL, slashes kept. */
function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

function decode(base64: string): string {
  return Buffer.from(base64.replace(/\n/g, ""), "base64").toString("utf8");
}

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "GitHubError";
  }

  static async from(response: Response, request: string): Promise<GitHubError> {
    const body = await response.text().catch(() => "");
    return new GitHubError(response.status, `${request}: ${response.status} ${body.slice(0, 200)}`);
  }
}
