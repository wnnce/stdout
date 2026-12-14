/**
 * Notes: short entries filed under `content/notes/<yyyy>/<mm>/<id>.json` by the month they were
 * written in (site time zone). They have no drafts: every change is one commit.
 */
import { NOTES_DIR, type Note, newId, noteFile, noteSchema, normalizeTags } from "@blog/content";
import type { Doc } from "@blog/document";
import type { Clock } from "../domain/clock";
import { describeIssues, ErrorCode, NotFoundError, ValidationError } from "../domain/errors";
import { jsonChange } from "../platform/content/files";
import type { ContentStore, StoredFile } from "../platform/content/types";
import type { ContentCatalog, PublishedNote } from "./catalog";
import type { ReferenceService } from "./references";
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

export interface NoteServiceDeps {
  readonly store: ContentStore;
  readonly catalog: Pick<ContentCatalog, "noteFiles" | "noteSummaries">;
  readonly references: Pick<ReferenceService, "assertReferable">;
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
    const files = await this.deps.catalog.noteFiles();
    const after = parseCursor(query.cursor);
    // Months newer than the cursor's note were on earlier pages: not read again.
    const cursorMonth = after
      ? monthOf(files.find((f) => f.path.endsWith(`/${after.id}.json`)))
      : null;
    const items: NoteSummary[] = [];
    let more = false;
    for (const { month, files: monthFiles } of byMonth(files)) {
      if (cursorMonth && month > cursorMonth) continue;
      const notes = (await this.deps.catalog.noteSummaries(monthFiles))
        .filter((note) => !after || isBefore(note, after))
        .sort(newestFirst);
      for (const note of notes) {
        if (items.length === limit) {
          more = true;
          break;
        }
        items.push(toSummary(note));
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
    const [, { data: site }] = await Promise.all([
      this.deps.references.assertReferable(input.doc),
      this.deps.settings.site(),
    ]);
    const note = this.parse({
      id: newId(),
      createdAt: this.deps.now().toISOString(),
      editHistory: [],
      tags: normalizeTags([...input.tags]),
      doc: input.doc,
    });
    const path = noteFile(note.id, note.createdAt, site.timezone);
    await this.deps.store.commit("content: add note", jsonChange(path, note), null);
    return note;
  }

  async update(id: string, input: NoteInput): Promise<void> {
    const [, { path, sha, note }] = await Promise.all([
      this.deps.references.assertReferable(input.doc),
      this.find(id),
    ]);
    const next = this.parse({
      ...note,
      doc: input.doc,
      tags: normalizeTags([...input.tags]),
      editHistory: [...note.editHistory, this.deps.now().toISOString()],
    });
    await this.deps.store.commit("content: edit note", jsonChange(path, next), sha);
  }

  async remove(id: string): Promise<void> {
    const { path, sha } = await this.find(id);
    await this.deps.store.commit("content: delete note", { path, content: null }, sha);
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

/** The `<yyyy>/<mm>` directory of a note file. */
function monthOf(file: StoredFile | undefined): string | null {
  return file ? (/\/(\d{4}\/\d{2})\/[^/]+\.json$/.exec(file.path)?.[1] ?? null) : null;
}

/** Note files grouped by their `<yyyy>/<mm>` directory, newest month first. */
function byMonth(files: readonly StoredFile[]): { month: string; files: StoredFile[] }[] {
  const months = new Map<string, StoredFile[]>();
  for (const file of files) {
    const month = monthOf(file);
    if (!month) continue;
    const monthFiles = months.get(month);
    if (monthFiles) monthFiles.push(file);
    else months.set(month, [file]);
  }
  return [...months.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, monthFiles]) => ({ month, files: monthFiles }));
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

function isBefore(note: PublishedNote, cursor: Cursor): boolean {
  const time = Date.parse(note.createdAt);
  return time < cursor.time || (time === cursor.time && note.id < cursor.id);
}

function newestFirst(a: PublishedNote, b: PublishedNote): number {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id);
}

function toSummary(note: PublishedNote): NoteSummary {
  const { refs: _refs, ...summary } = note;
  return summary;
}
