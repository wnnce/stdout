import { CONTENT_FORMAT, FORMAT_FILE, formatSchema } from "@blog/content";
import { ContentFormatError } from "../../domain/errors";
import type { DeployStatus, Revision } from "../../domain/publishing";
import { jsonChange, readJson } from "./files";
import type { ContentStore, FileChange, GuardedChange, StoredFile } from "./types";

/**
 * A store that keeps `content/format.json` in step with this code (Design 05). Before every
 * write it reads the recorded format (a missing file is 0):
 *
 * - newer than `format`: refuses with `ContentFormatError`. This code would drop the fields it
 *   does not know, so an instance pinned back to an older version must not publish.
 * - older: records `format` first, as its own commit, so older versions refuse from now on.
 *
 * Reads are passed through: older content is always readable, newer content is only a risk
 * when it is written back.
 */
export class FormatGuardedStore implements ContentStore {
  constructor(
    private readonly store: ContentStore,
    private readonly format: number = CONTENT_FORMAT,
  ) {}

  list(dir: string): Promise<StoredFile[]> {
    return this.store.list(dir);
  }

  read(path: string): Promise<{ content: string; sha: string } | null> {
    return this.store.read(path);
  }

  load(file: StoredFile): Promise<string> {
    return this.store.load(file);
  }

  async commit(message: string, change: FileChange, expectedSha: string | null): Promise<string> {
    await this.checkFormat();
    return this.store.commit(message, change, expectedSha);
  }

  async commitMany(message: string, changes: readonly GuardedChange[]): Promise<string> {
    await this.checkFormat();
    return this.store.commitMany(message, changes);
  }

  history(path: string): Promise<Revision[]> {
    return this.store.history(path);
  }

  readAt(path: string, commit: string): Promise<string | null> {
    return this.store.readAt(path, commit);
  }

  deployStatus(): Promise<DeployStatus | null> {
    return this.store.deployStatus();
  }

  private async checkFormat(): Promise<void> {
    const file = await readJson(this.store, FORMAT_FILE, formatSchema);
    const found = file?.data.format ?? 0;
    if (found > this.format) throw new ContentFormatError(found, this.format);
    if (found === this.format) return;
    await this.store.commit(
      `content: record content format ${this.format}`,
      jsonChange(FORMAT_FILE, { format: this.format }),
      file?.sha ?? null,
    );
  }
}
