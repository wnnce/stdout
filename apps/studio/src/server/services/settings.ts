/**
 * The settings files: `site.json`, `links.json` and `notices.json`. Each is edited as a whole
 * and saved as one commit, guarded by the blob sha it was loaded with.
 */
import {
  type FriendLink,
  LINKS_FILE,
  linksSchema,
  type Notice,
  NOTICES_FILE,
  noticesSchema,
  SITE_FILE,
  type Site,
  siteSchema,
} from "@blog/content";
import type { z } from "zod";
import { describeIssues, ErrorCode, NotFoundError, ValidationError } from "../domain/errors";
import { jsonChange, type ParsedFile, readJson } from "../platform/content/files";
import type { ContentStore } from "../platform/content/types";

/** A settings file as the editor sees it; `sha` is null while the file does not exist. */
export interface SettingsFile<T> {
  readonly data: T;
  readonly sha: string | null;
}

export interface SettingsServiceDeps {
  readonly store: ContentStore;
}

export class SettingsService {
  constructor(private readonly deps: SettingsServiceDeps) {}

  async site(): Promise<ParsedFile<Site>> {
    const site = await readJson(this.deps.store, SITE_FILE, siteSchema);
    if (!site) throw new NotFoundError("content/site.json 不存在", ErrorCode.SITE_NOT_FOUND);
    return site;
  }

  /** Validates and commits `site.json`; returns the new blob sha. */
  async saveSite(value: unknown, expectedSha: string | null): Promise<string> {
    const site = this.parse(siteSchema, value);
    return this.save(SITE_FILE, site, expectedSha, "update site settings");
  }

  async links(): Promise<SettingsFile<FriendLink[]>> {
    return (await readJson(this.deps.store, LINKS_FILE, linksSchema)) ?? { data: [], sha: null };
  }

  async saveLinks(value: unknown, expectedSha: string | null): Promise<string> {
    const links = this.parse(linksSchema, value);
    return this.save(LINKS_FILE, links, expectedSha, "update links");
  }

  async notices(): Promise<SettingsFile<Notice[]>> {
    return (
      (await readJson(this.deps.store, NOTICES_FILE, noticesSchema)) ?? { data: [], sha: null }
    );
  }

  async saveNotices(value: unknown, expectedSha: string | null): Promise<string> {
    const notices = this.parse(noticesSchema, value);
    return this.save(NOTICES_FILE, notices, expectedSha, "update notices");
  }

  private parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ValidationError(describeIssues(parsed.error));
    return parsed.data;
  }

  private async save(
    path: string,
    value: unknown,
    expectedSha: string | null,
    message: string,
  ): Promise<string> {
    const change = jsonChange(path, value);
    await this.deps.store.commit(`content: ${message}`, change, expectedSha);
    return change.sha;
  }
}
