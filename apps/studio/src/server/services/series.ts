/**
 * `series.json`: edited as a whole and saved as one commit, like the settings files. A post names
 * its series by id, so a series still holding published posts cannot be removed.
 */
import { type Series, SERIES_FILE, seriesListSchema } from "@blog/content";
import { describeIssues, ValidationError } from "../domain/errors";
import { jsonChange, readJson } from "../platform/content/files";
import type { ContentStore } from "../platform/content/types";
import type { ContentCatalog } from "./catalog";
import type { SettingsFile } from "./settings";

export interface SeriesServiceDeps {
  readonly store: ContentStore;
  readonly catalog: Pick<ContentCatalog, "posts">;
}

export class SeriesService {
  constructor(private readonly deps: SeriesServiceDeps) {}

  async list(): Promise<SettingsFile<Series[]>> {
    return (
      (await readJson(this.deps.store, SERIES_FILE, seriesListSchema)) ?? { data: [], sha: null }
    );
  }

  /** Validates and commits `series.json`; returns the new blob sha. */
  async save(value: unknown, expectedSha: string | null): Promise<string> {
    const parsed = seriesListSchema.safeParse(value);
    if (!parsed.success) throw new ValidationError(describeIssues(parsed.error));
    const kept = new Set(parsed.data.map((series) => series.id));
    const { data: before } = await this.list();
    const posts = await this.deps.catalog.posts();
    for (const removed of before.filter((series) => !kept.has(series.id))) {
      const members = posts.filter((post) => post.series === removed.id);
      if (members.length > 0) {
        const titles = members.map((post) => `《${post.title}》`).join("");
        throw new ValidationError(`系列“${removed.title}”下还有文章${titles}，先把它们移出系列`);
      }
    }
    const change = jsonChange(SERIES_FILE, parsed.data);
    await this.deps.store.commit("content: update series", change, expectedSha);
    return change.sha;
  }
}
