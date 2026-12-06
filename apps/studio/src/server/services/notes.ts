/**
 * Notes: short entries filed under `content/notes/<yyyy>/<mm>/<id>.json` by the month they were
 * written in (site time zone). They have no drafts: every change is one commit.
 */
import { NOTES_DIR, type Note, newId, noteFile, noteSchema, normalizeTags } from "@blog/content";
import type { Doc } from "@blog/document";
import { plainText } from "@blog/document/text";
import type { Clock } from "../domain/clock";
import { describeIssues, ErrorCode, NotFoundError, ValidationError } from "../domain/errors";
import type { ContentIndex } from "../platform/content/content-index";
import { jsonChange } from "../platform/content/files";
import type { ContentStore, StoredFile } from "../platform/content/types";
import type { SettingsService } from "./settings";

/** A note in the list: its text cut short, not the document (the editor loads that on demand). */
export interface NoteSummary {
  readonly id: string;
  readonly createdAt: string;
  readonly tags: readonly string[];
  readonly excerpt: string;
  readonly images: number;
}

export interface NotePage {
  readonly items: NoteSummary[];
  /** Cursor for the next page (`<createdAt>~<id>` of the last item), null at the end. */
  readonly next: string | null;
}

export interface NoteInput {
  readonly doc: Doc;
  readonly tags: readonly string[];
}

export const NOTE_PAGE_DEFAULT = 30;
export const NOTE_PAGE_MAX = 100;
const EXCERPT_LENGTH = 280;

export interface NoteServiceDeps {
  readonly store: ContentStore;
  readonly index: ContentIndex;
  readonly settings: Pick<SettingsService, "site">;
  readonly now: Clock;
}

export class NoteService {
  constructor(private readonly deps: NoteServiceDeps) {}

  /**
   * A page of notes, newest first. The file list alone gives the order of months, so months are
   * read newest first and reading stops once the page is full.
   */
  async list(query: { cursor?: string | undefined; limit?: number | undefined } = {}) {
    const limit = Math.min(NOTE_PAGE_MAX, Math.max(1, query.limit ?? NOTE_PAGE_DEFAULT));
    const files = await this.deps.store.list(NOTES_DIR);
    this.deps.index.prune(NOTES_DIR, files);
    const after = parseCursor(query.cursor);
    const items: NoteSummary[] = [];
    let more = false;
    for (const month of byMonth(files)) {
      const notes = (await this.deps.index.summaries(month, summarize))
        .filter((note) => !after || isBefore(note, after))
        .sort(newestFirst);
      for (const note of notes) {
        if (items.length === limit) {
          more = true;
          break;
        }
        items.push(note);
      }
      if (more) break;
    }
    const last = items.at(-1);
    return { items, next: more && last ? `${last.createdAt}~${last.id}` : null } satisfies NotePage;
  }

  /** One note with its full document, for editing. */
  async get(id: string): Promise<Note> {
    return (await this.find(id)).note;
  }

  async create(input: NoteInput): Promise<Note> {
    const { data: site } = await this.deps.settings.site();
    const note = this.parse({
      id: newId(),
      createdAt: this.deps.now().toISOString(),
      tags: normalizeTags([...input.tags]),
      doc: input.doc,
    });
    const path = noteFile(note.id, note.createdAt, site.timezone);
    await this.deps.store.commit("content: add note", [jsonChange(path, note)], { [path]: null });
    return note;
  }

  async update(id: string, input: NoteInput): Promise<void> {
    const { path, sha, note } = await this.find(id);
    const next = this.parse({ ...note, doc: input.doc, tags: normalizeTags([...input.tags]) });
    await this.deps.store.commit("content: edit note", [jsonChange(path, next)], { [path]: sha });
  }

  async remove(id: string): Promise<void> {
    const { path, sha } = await this.find(id);
    await this.deps.store.commit("content: delete note", [{ path, content: null }], {
      [path]: sha,
    });
  }

  private parse(value: unknown): Note {
    const parsed = noteSchema.safeParse(value);
    if (!parsed.success) throw new ValidationError(describeIssues(parsed.error));
    return parsed.data;
  }

  private async find(id: string) {
    for (const file of await this.deps.store.list(NOTES_DIR)) {
      if (!file.path.endsWith(`/${id}.json`)) continue;
      return {
        path: file.path,
        sha: file.sha,
        note: noteSchema.parse(JSON.parse(await this.deps.store.load(file))),
      };
    }
    throw new NotFoundError("随记不存在", ErrorCode.NOTE_NOT_FOUND);
  }
}

/** Note files grouped by their `<yyyy>/<mm>` directory, newest month first. */
function byMonth(files: readonly StoredFile[]): StoredFile[][] {
  const months = new Map<string, StoredFile[]>();
  for (const file of files) {
    const month = /\/(\d{4}\/\d{2})\/[^/]+\.json$/.exec(file.path)?.[1];
    if (!month) continue;
    months.set(month, [...(months.get(month) ?? []), file]);
  }
  return [...months.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([, monthFiles]) => monthFiles);
}

interface Cursor {
  readonly time: number;
  readonly id: string;
}

function parseCursor(cursor: string | undefined): Cursor | null {
  if (!cursor) return null;
  const [time = "", id = ""] = cursor.split("~");
  const parsed = Date.parse(time);
  return Number.isNaN(parsed) ? null : { time: parsed, id };
}

function isBefore(note: NoteSummary, cursor: Cursor): boolean {
  const time = Date.parse(note.createdAt);
  return time < cursor.time || (time === cursor.time && note.id < cursor.id);
}

function newestFirst(a: NoteSummary, b: NoteSummary): number {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id);
}

function summarize(raw: unknown): NoteSummary | null {
  const parsed = noteSchema.safeParse(raw);
  if (!parsed.success) return null;
  const note = parsed.data;
  const text = plainText(note.doc)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return {
    id: note.id,
    createdAt: note.createdAt,
    tags: note.tags,
    excerpt: text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH)}…` : text,
    images: JSON.stringify(note.doc).match(/"type":"image"/g)?.length ?? 0,
  };
}
