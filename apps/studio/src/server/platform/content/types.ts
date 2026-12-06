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


/** Blob shas the caller last saw, by path; null means the file must not exist yet. */
export type ExpectedShas = Readonly<Record<string, string | null>>;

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
   * Writes all changes as one commit and returns its id. A path in `expected` whose current sha
   * differs throws `ContentConflictError`, and nothing is written.
   */
  commit(message: string, changes: readonly FileChange[], expected: ExpectedShas): Promise<string>;
  history(path: string): Promise<Revision[]>;
  readAt(path: string, commit: string): Promise<string | null>;
  deployStatus(): Promise<DeployStatus | null>;
}

/** Git's blob id for some content: sha1("blob <length>\0<bytes>"). */
export function blobSha(content: string): string {
  const bytes = new TextEncoder().encode(content);
  const hasher = new Bun.CryptoHasher("sha1");
  hasher.update(`blob ${bytes.length}\0`);
  hasher.update(bytes);
  return hasher.digest("hex");
}
