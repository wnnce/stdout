import { describe, expect, test } from "bun:test";
import { ErrorCode } from "../domain/errors";
import { openDb } from "./db/sqlite";
import { Drafts } from "./drafts";

/** A draft that is not listed: no summary. */
const content = (data: unknown) => ({ data, summary: null });

/** A clock frozen at one instant: timestamps must still increase. */
const frozen = () => new Date("2026-12-06T00:00:00Z");

describe("drafts", () => {
  test("saves need the timestamp of the last save", async () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    const first = await drafts.save("post:a", content({ v: 1 }), {
      expectedUpdatedAt: null,
      baseSha: "s1",
    });
    await expect(
      drafts.save("post:a", content({ v: 2 }), { expectedUpdatedAt: null, baseSha: null }),
    ).rejects.toMatchObject({ code: ErrorCode.DRAFT_CONFLICT });
    const second = await drafts.save("post:a", content({ v: 2 }), {
      expectedUpdatedAt: first,
      baseSha: null,
    });
    // Same millisecond, still a new timestamp; the base sha of the first save is kept.
    expect(second).toBeGreaterThan(first);
    expect(await drafts.get("post:a")).toMatchObject({
      data: { v: 2 },
      baseSha: "s1",
      updatedAt: second,
    });
    await expect(
      drafts.save("post:a", content({ v: 3 }), { expectedUpdatedAt: first, baseSha: null }),
    ).rejects.toMatchObject({ code: ErrorCode.DRAFT_CONFLICT });
  });

  test("of two saves racing from the same version, exactly one wins", async () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    const created = await Promise.allSettled([
      drafts.save("post:a", content({ tab: 1 }), { expectedUpdatedAt: null, baseSha: null }),
      drafts.save("post:a", content({ tab: 2 }), { expectedUpdatedAt: null, baseSha: null }),
    ]);
    expect(created.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const at = (await drafts.get("post:a"))?.updatedAt ?? 0;
    const updated = await Promise.allSettled([
      drafts.save("post:a", content({ tab: 1 }), { expectedUpdatedAt: at, baseSha: null }),
      drafts.save("post:a", content({ tab: 2 }), { expectedUpdatedAt: at, baseSha: null }),
    ]);
    expect(updated.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  test("put replaces without a check and keeps the base sha unless given one", async () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    const saved = await drafts.save("about", content({ v: 1 }), {
      expectedUpdatedAt: null,
      baseSha: "s1",
    });
    const put = await drafts.put("about", content({ v: 2 }));
    expect(put).toBeGreaterThan(saved);
    expect(await drafts.get("about")).toMatchObject({ data: { v: 2 }, baseSha: "s1" });
    await drafts.put("about", content({ v: 3 }), { baseSha: null });
    expect((await drafts.get("about"))?.baseSha).toBeNull();
    expect(await drafts.put("post:new", content({ v: 1 }), { baseSha: "s9" })).toBeNumber();
    expect(await drafts.keys("post:")).toEqual(["post:new"]);
    await drafts.delete("about");
    expect(await drafts.get("about")).toBeNull();
  });

  test("existence and keys are read without the drafts", async () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    for (const key of ["post:a", "post:b", "about", "posts:x", "post;y"]) {
      await drafts.put(key, content({ v: 1 }));
    }
    expect(await drafts.exists("post:a")).toBe(true);
    expect(await drafts.exists("post:z")).toBe(false);
    // Only keys under the prefix: not its neighbours in key order.
    expect((await drafts.keys("post:")).sort()).toEqual(["post:a", "post:b"]);
  });

  test("listings read the summaries stored with the drafts, not the drafts", async () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    const at = await drafts.put("post:a", {
      data: { title: "A", doc: { type: "doc", content: [] } },
      summary: { title: "A", tags: ["x"] },
    });
    await drafts.put("about", content({ title: "not a post" }));
    expect(await drafts.summaries("post:")).toEqual([
      { key: "post:a", updatedAt: at, summary: { title: "A", tags: ["x"] } },
    ]);
    // A save replaces the summary with the data.
    await drafts.save(
      "post:a",
      { data: { title: "B" }, summary: { title: "B", tags: [] } },
      { expectedUpdatedAt: at, baseSha: null },
    );
    expect((await drafts.summaries("post:"))[0]?.summary).toEqual({ title: "B", tags: [] });
  });
});
