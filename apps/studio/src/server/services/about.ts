/** The about page: one document with a draft, published as `content/pages/about.json`. */
import { ABOUT_FILE, pageSchema } from "@blog/content";
import { type Doc, EMPTY_DOC } from "@blog/document";
import type { Clock } from "../domain/clock";
import { describeIssues, ValidationError } from "../domain/errors";
import { docSchema } from "../domain/post";
import { jsonChange, readJson } from "../platform/content/files";
import type { ContentStore } from "../platform/content/types";
import type { Drafts } from "../platform/drafts";
import type { ReferenceService } from "./references";

export interface AboutPage {
  readonly doc: Doc;
  /** Timestamp of the saved draft, sent back on the next save; null without a draft. */
  readonly draftUpdatedAt: number | null;
  readonly published: boolean;
}

export interface AboutServiceDeps {
  readonly store: ContentStore;
  readonly drafts: Drafts;
  readonly references: Pick<ReferenceService, "assertPublished">;
  readonly now: Clock;
}

const DRAFT_KEY = "about";

export class AboutService {
  constructor(private readonly deps: AboutServiceDeps) {}

  async get(): Promise<AboutPage> {
    const record = await this.deps.drafts.get(DRAFT_KEY);
    const file = await readJson(this.deps.store, ABOUT_FILE, pageSchema);
    return {
      doc: record ? docSchema.parse(record.data) : (file?.data.doc ?? EMPTY_DOC),
      draftUpdatedAt: record?.updatedAt ?? null,
      published: file !== null,
    };
  }

  async saveDraft(doc: Doc, expectedUpdatedAt: number | null): Promise<number> {
    let baseSha: string | null = null;
    if (!(await this.deps.drafts.get(DRAFT_KEY))) {
      baseSha = (await this.deps.store.read(ABOUT_FILE))?.sha ?? null;
    }
    return this.deps.drafts.save(DRAFT_KEY, doc, { expectedUpdatedAt, baseSha });
  }

  async publish(): Promise<void> {
    const record = await this.deps.drafts.get(DRAFT_KEY);
    if (!record) throw new ValidationError("没有需要发布的修改");
    const page = pageSchema.safeParse({
      updatedAt: this.deps.now().toISOString(),
      doc: record.data,
    });
    if (!page.success) throw new ValidationError(describeIssues(page.error));
    await this.deps.references.assertPublished(page.data.doc);
    await this.deps.store.commit(
      "content: update about",
      jsonChange(ABOUT_FILE, page.data),
      record.baseSha,
    );
    await this.deps.drafts.delete(DRAFT_KEY);
  }
}
