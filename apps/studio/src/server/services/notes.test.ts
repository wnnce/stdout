import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { ErrorCode } from "../domain/errors";
import { openDb } from "../platform/db/sqlite";
import { ContentIndex } from "../platform/content/content-index";
import type { ContentStore } from "../platform/content/types";
import { createStudio, doc, silentLogger, steppingClock, tempRepo } from "../testing";
import { ContentCatalog } from "./catalog";
import { NoteService, type NoteServiceDeps } from "./notes";

/** A note service's dependencies over `store`, with its own index. */
function noteDeps(
  root: string,
  store: ContentStore,
): NoteServiceDeps & { catalog: ContentCatalog } {
  const studio = createStudio(root);
  const index = new ContentIndex({ db: openDb(":memory:"), store, logger: silentLogger() });
  return {
    store,
    catalog: new ContentCatalog({ store, index }),
    references: studio.references,
    settings: studio.settings,
    now: steppingClock(),
  };
}

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe("notes", () => {
  test("are filed by month in the site time zone and edited in place", async () => {
    root = await tempRepo();
    const { notes } = createStudio(root);
    const note = await notes.create({ doc: doc("随手记"), tags: ["想法"] });
    expect(note.editHistory).toEqual([]);
    // The clock starts at 2026-12-06T02:00Z: the 6th in Shanghai.
    expect(await Bun.file(join(root, `content/notes/2026/12/${note.id}.json`)).exists()).toBe(true);
    await notes.update(note.id, { doc: doc("改过了"), tags: [] });
    expect((await notes.list()).items[0]?.excerpt).toBe("改过了");
    expect((await notes.get(note.id)).doc).toEqual(doc("改过了"));
    await notes.remove(note.id);
    expect(await notes.list()).toEqual({ items: [], next: null });
    await expect(notes.get(note.id)).rejects.toMatchObject({ code: ErrorCode.NOTE_NOT_FOUND });
  });

  test("each edit of an old note is recorded in its original file across months", async () => {
    const id = "noteold1";
    const path = "content/notes/2026/11/noteold1.json";
    const createdAt = "2026-11-30T15:55:00Z";
    root = await tempRepo({ [path]: { id, createdAt, doc: doc("Original") } });
    let time = "2026-11-30T16:00:00.000Z";
    const { notes } = createStudio(root, { now: () => new Date(time) });
    expect((await notes.get(id)).editHistory).toEqual([]);

    await notes.update(id, { doc: doc("First edit"), tags: [] });
    const firstEdit = time;
    time = "2026-12-01T00:00:00.000Z";
    await notes.update(id, { doc: doc("Second edit"), tags: ["tag"] });

    expect(await Bun.file(join(root, path)).json()).toEqual({
      id,
      createdAt,
      editHistory: [firstEdit, time],
      doc: doc("Second edit"),
      tags: ["tag"],
    });
    expect(await Bun.file(join(root, "content/notes/2026/12", `${id}.json`)).exists()).toBe(false);
  });

  test("page across months by cursor, reading only the months needed", async () => {
    const files: Record<string, unknown> = {};
    // Shanghai time: two in December, three in November, two in October.
    const times = [
      ["note0001", "2026-12-05T02:00:00Z"],
      ["note0002", "2026-12-01T02:00:00Z"],
      ["note0003", "2026-11-20T02:00:00Z"],
      ["note0004", "2026-11-10T02:00:00Z"],
      ["note0005", "2026-11-10T02:00:00Z"],
      ["note0006", "2026-10-20T02:00:00Z"],
      ["note0007", "2026-10-01T02:00:00Z"],
    ] as const;
    for (const [id, createdAt] of times) {
      const month = createdAt.slice(0, 7).replace("-", "/");
      files[`content/notes/${month}/${id}.json`] = {
        id,
        createdAt,
        tags: [],
        doc: doc(`随记 ${id}`),
      };
    }
    root = await tempRepo(files);
    const { store, notes } = createStudio(root);
    const loads: string[] = [];
    const load = store.load.bind(store);
    store.load = (file) => {
      loads.push(file.path);
      return load(file);
    };
    const first = await notes.list({ limit: 3 });
    expect(first.items.map((n) => n.id)).toEqual(["note0001", "note0002", "note0003"]);
    expect(first.next).toBe("2026-11-20T02:00:00Z~note0003");
    expect(loads.some((path) => path.includes("/2026/10/"))).toBe(false);
    const second = await notes.list({ limit: 3, cursor: first.next ?? undefined });
    // Same timestamp: ordered by id, descending.
    expect(second.items.map((n) => n.id)).toEqual(["note0005", "note0004", "note0006"]);
    // The third page starts in October: December and November are not read again.
    const deps = noteDeps(root, store);
    const months: string[] = [];
    const paging = new NoteService({
      ...deps,
      catalog: {
        noteFiles: () => deps.catalog.noteFiles(),
        noteSummaries: (monthFiles) => {
          months.push(monthFiles[0]?.path.split("/").slice(2, 4).join("/") ?? "");
          return deps.catalog.noteSummaries(monthFiles);
        },
      },
    });
    const cursor = second.next ?? undefined;
    expect((await paging.list({ limit: 3, cursor })).items.map((n) => n.id)).toEqual(["note0007"]);
    expect(months).toEqual(["2026/10"]);
    const third = await notes.list({ limit: 3, cursor: second.next ?? undefined });
    expect(third.items.map((n) => n.id)).toEqual(["note0007"]);
    expect(third.next).toBeNull();
    expect(first.items[0]?.excerpt).toBe("随记 note0001");
  });
});
