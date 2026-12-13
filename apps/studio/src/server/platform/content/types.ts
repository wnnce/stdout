import { createHash } from "node:crypto";
import type { DeployStatus, Revision } from "../../domain/publishing";

/** One content file as stored in git. */
export interface StoredFile {
  readonly path: string;
  /** Git blob sha of the content, identical for both stores. */
  readonly sha: string;
}

export interface FileChange {
  readonly path: string;
  /** New content, or null to delete the file. */
  readonly content: string | null;
}

/** A change with the blob sha the caller read: null when the file must not exist yet. */
export interface GuardedChange extends FileChange {
  readonly expectedSha: string | null;
}

/**
 * Where content is read from and published to. `GitHubStore` commits through the GitHub API;
 * `LocalStore` writes into a working copy (development, tests, or self-hosting without GitHub).
 */
export interface ContentStore {
  /** JSON files under a directory, recursively, sorted by path. */
  list(dir: string): Promise<StoredFile[]>;
  read(path: string): Promise<{ content: string; sha: string } | null>;
  /** Content of a file from `list`, cheaper than `read` for many files. */
  load(file: StoredFile): Promise<string>;
  /**
   * Writes one file's change as one commit and returns its id. `expectedSha` is the blob sha the
   * caller read (null: the file must not exist yet); when the file's current sha differs this
   * throws `ContentConflictError` and nothing is written.
   */
  commit(message: string, change: FileChange, expectedSha: string | null): Promise<string>;
  /**
   * Writes several files' changes as one commit and returns its id. When any file's current
   * sha is not its `expectedSha`, this throws `ContentConflictError` naming those files and
   * nothing is written.
   */
  commitMany(message: string, changes: readonly GuardedChange[]): Promise<string>;
  history(path: string): Promise<Revision[]>;
  readAt(path: string, commit: string): Promise<string | null>;
  deployStatus(): Promise<DeployStatus | null>;
}

/** Git's blob id for some content: sha1("blob <length>\0<bytes>"). */
export function blobSha(content: string): string {
  const bytes = new TextEncoder().encode(content);
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}
