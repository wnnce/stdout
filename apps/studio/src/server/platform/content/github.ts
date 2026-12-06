import { ContentConflictError } from "../../domain/errors";
import { COMMIT_PATTERN, type DeployStatus, type Revision } from "../../domain/publishing";
import {
  type ContentStore,
  type ExpectedShas,
  type FileChange,
  type StoredFile,
} from "./types";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

interface TreeEntry {
  path: string;
  type: string;
  sha: string;
}

/**
 * Content in a GitHub repository, through the REST API (no local clone). Publishing builds one
 * commit with the Git Data API: tree on top of the branch head, commit, then a fast-forward of
 * the branch. If the branch moved meanwhile (for example a code push), it retries on the new
 * head; changed content files are reported as conflicts instead.
 */
export class GitHubStore implements ContentStore {
  private readonly api: string;

  constructor(
    private readonly token: string,
    readonly repo: string,
    private readonly branch = "main",
    private readonly fetcher: Fetch = fetch,
  ) {
    this.api = `https://api.github.com/repos/${repo}`;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await this.fetcher(`${this.api}${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new GitHubError(
        response.status,
        `${init.method ?? "GET"} ${path}: ${response.status} ${body.slice(0, 200)}`,
      );
    }
    return (await response.json()) as T;
  }

  private async head(): Promise<{ commit: string; tree: string }> {
    const ref = await this.request<{ object: { sha: string } }>(`/git/ref/heads/${this.branch}`);
    const commit = await this.request<{ tree: { sha: string } }>(`/git/commits/${ref.object.sha}`);
    return { commit: ref.object.sha, tree: commit.tree.sha };
  }

  private async tree(sha: string): Promise<TreeEntry[]> {
    const tree = await this.request<{ tree: TreeEntry[]; truncated: boolean }>(
      `/git/trees/${sha}?recursive=1`,
    );
    if (tree.truncated) throw new Error("Repository tree too large for one request");
    return tree.tree;
  }

  async list(dir: string): Promise<StoredFile[]> {
    const { tree } = await this.head();
    const prefix = `${dir.replace(/\/$/, "")}/`;
    return (await this.tree(tree))
      .filter((e) => e.type === "blob" && e.path.startsWith(prefix) && e.path.endsWith(".json"))
      .map((e) => ({ path: e.path, sha: e.sha }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  private blobCache = new Map<string, string>();

  private async blob(sha: string): Promise<string> {
    const cached = this.blobCache.get(sha);
    if (cached !== undefined) return cached;
    const blob = await this.request<{ content: string; encoding: string }>(`/git/blobs/${sha}`);
    const bytes = Uint8Array.from(atob(blob.content.replace(/\n/g, "")), (c) => c.charCodeAt(0));
    const content = new TextDecoder().decode(bytes);
    this.blobCache.set(sha, content);
    return content;
  }

  private async fileSha(path: string, treeSha?: string): Promise<string | null> {
    const tree = await this.tree(treeSha ?? (await this.head()).tree);
    return tree.find((e) => e.type === "blob" && e.path === path)?.sha ?? null;
  }

  async read(path: string) {
    const sha = await this.fileSha(path);
    return sha ? { content: await this.blob(sha), sha } : null;
  }

  load(file: StoredFile): Promise<string> {
    return this.blob(file.sha);
  }

  async commit(
    message: string,
    changes: readonly FileChange[],
    expected: ExpectedShas,
  ): Promise<string> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const head = await this.head();
      const entries = await this.tree(head.tree);
      const conflicts = Object.entries(expected)
        .filter(([path, sha]) => (entries.find((e) => e.path === path)?.sha ?? null) !== sha)
        .map(([path]) => path);
      if (conflicts.length > 0) throw new ContentConflictError(conflicts);
      const tree = await this.request<{ sha: string }>("/git/trees", {
        method: "POST",
        body: JSON.stringify({
          base_tree: head.tree,
          tree: changes.map((change) =>
            change.content === null
              ? { path: change.path, mode: "100644", type: "blob", sha: null }
              : { path: change.path, mode: "100644", type: "blob", content: change.content },
          ),
        }),
      });
      const commit = await this.request<{ sha: string }>("/git/commits", {
        method: "POST",
        body: JSON.stringify({ message, tree: tree.sha, parents: [head.commit] }),
      });
      try {
        await this.request(`/git/refs/heads/${this.branch}`, {
          method: "PATCH",
          body: JSON.stringify({ sha: commit.sha, force: false }),
        });
        return commit.sha;
      } catch (error) {
        // 422: not a fast-forward, the branch moved. Rebuild on the new head.
        if (error instanceof GitHubError && error.status === 422) continue;
        throw error;
      }
    }
    throw new Error("The branch kept moving; try publishing again");
  }

  async history(path: string): Promise<Revision[]> {
    const commits = await this.request<
      { sha: string; commit: { message: string; committer: { date: string } } }[]
    >(
      `/commits?sha=${encodeURIComponent(this.branch)}&path=${encodeURIComponent(path)}&per_page=50`,
    );
    return commits.map((c) => ({
      commit: c.sha,
      message: c.commit.message.split("\n")[0] ?? "",
      date: c.commit.committer.date,
    }));
  }

  async readAt(path: string, commit: string): Promise<string | null> {
    if (!COMMIT_PATTERN.test(commit)) return null;
    const data = await this.request<{ tree: { sha: string } }>(`/git/commits/${commit}`).catch(
      () => null,
    );
    if (!data) return null;
    const sha = await this.fileSha(path, data.tree.sha);
    return sha ? this.blob(sha) : null;
  }

  async deployStatus(): Promise<DeployStatus | null> {
    const runs = await this.request<{
      workflow_runs: {
        status: string;
        conclusion: string | null;
        html_url: string;
        updated_at: string;
        head_sha: string;
      }[];
    }>(`/actions/runs?branch=${encodeURIComponent(this.branch)}&per_page=1`).catch(() => null);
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
}

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}
