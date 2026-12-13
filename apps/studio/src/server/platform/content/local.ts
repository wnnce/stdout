import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { ContentConflictError } from "../../domain/errors";
import { COMMIT_PATTERN, type DeployStatus, type Revision } from "../../domain/publishing";
import {
  blobSha,
  type ContentStore,
  type FileChange,
  type GuardedChange,
  type StoredFile,
} from "./types";

/**
 * Content in a local working copy. With `gitCommit`, every publish is also a git commit (so
 * history works); otherwise files are written and history is empty.
 */
export class LocalStore implements ContentStore {
  readonly root: string;

  constructor(
    root: string,
    private readonly gitCommit = false,
  ) {
    this.root = resolve(root);
  }

  private abs(path: string): string {
    const full = resolve(this.root, path);
    if (!full.startsWith(`${this.root}/`)) throw new Error(`Path outside the store: ${path}`);
    return full;
  }

  async list(dir: string): Promise<StoredFile[]> {
    const base = this.abs(dir);
    if (!existsSync(base)) return [];
    const entries = await readdir(base, { recursive: true, withFileTypes: true });
    const files: StoredFile[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
      const full = join(entry.parentPath, entry.name);
      files.push({ path: relative(this.root, full), sha: blobSha(await readFile(full, "utf8")) });
    }
    return files.sort((a, b) => a.path.localeCompare(b.path));
  }

  async read(path: string) {
    try {
      const content = await readFile(this.abs(path), "utf8");
      return { content, sha: blobSha(content) };
    } catch {
      return null;
    }
  }

  async load(file: StoredFile): Promise<string> {
    return readFile(this.abs(file.path), "utf8");
  }

  commit(message: string, change: FileChange, expectedSha: string | null): Promise<string> {
    return this.commitMany(message, [{ ...change, expectedSha }]);
  }

  async commitMany(message: string, changes: readonly GuardedChange[]): Promise<string> {
    const conflicts: string[] = [];
    for (const change of changes) {
      const current = await this.read(change.path);
      if ((current?.sha ?? null) !== change.expectedSha) conflicts.push(change.path);
    }
    if (conflicts.length > 0) throw new ContentConflictError(conflicts);
    for (const change of changes) {
      const full = this.abs(change.path);
      if (change.content === null) await rm(full, { force: true });
      else {
        await mkdir(dirname(full), { recursive: true });
        await writeFile(full, change.content);
      }
    }
    if (!this.gitCommit) return "local";
    const paths = changes.map((change) => change.path);
    await this.git(["add", "--all", "--", ...paths]);
    await this.git(["commit", "-m", message, "--", ...paths]);
    return (await this.git(["rev-parse", "HEAD"])).trim();
  }

  async history(path: string): Promise<Revision[]> {
    if (!this.gitCommit) return [];
    const out = await this.git(["log", "--format=%H%x1f%s%x1f%cI", "-n", "50", "--", path]);
    return out
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [commit = "", message = "", date = ""] = line.split("\x1f");
        return { commit, message, date };
      });
  }

  async readAt(path: string, commit: string): Promise<string | null> {
    if (!this.gitCommit || !COMMIT_PATTERN.test(commit)) return null;
    try {
      return await this.git(["show", `${commit}:${path}`]);
    } catch {
      return null;
    }
  }

  async deployStatus(): Promise<DeployStatus | null> {
    return null;
  }

  private async git(args: string[]): Promise<string> {
    const proc = Bun.spawn(["git", ...args], { cwd: this.root, stdout: "pipe", stderr: "pipe" });
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (code !== 0) throw new Error(`git ${args[0]} failed: ${err.trim()}`);
    return out;
  }
}
