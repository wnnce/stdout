import { describe, expect, test } from "bun:test";
import { ErrorCode } from "../domain/errors";
import { openDb } from "./db/sqlite";
import { Drafts } from "./drafts";

/** A clock frozen at one instant: timestamps must still increase. */
const frozen = () => new Date("2026-12-06T00:00:00Z");

describe("drafts", () => {
  test("saves need the timestamp of the last save", async () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    const first = await drafts.save("post:a", { v: 1 }, { expectedUpdatedAt: null, baseSha: "s1" });
    await expect(
      drafts.save("post:a", { v: 2 }, { expectedUpdatedAt: null, baseSha: null }),
    ).rejects.toMatchObject({ code: ErrorCode.DRAFT_CONFLICT });
    const second = await drafts.save(
      "post:a",
      { v: 2 },
      { expectedUpdatedAt: first, baseSha: null },
    );
    // Same millisecond, still a new timestamp; the base sha of the first save is kept.
    expect(second).toBeGreaterThan(first);
    expect(await drafts.get("post:a")).toMatchObject({
      data: { v: 2 },
      baseSha: "s1",
      updatedAt: second,
    });
    await expect(
      drafts.save("post:a", { v: 3 }, { expectedUpdatedAt: first, baseSha: null }),
    ).rejects.toMatchObject({ code: ErrorCode.DRAFT_CONFLICT });
  });

  test("of two saves racing from the same version, exactly one wins", async () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    const created = await Promise.allSettled([
      drafts.save("post:a", { tab: 1 }, { expectedUpdatedAt: null, baseSha: null }),
      drafts.save("post:a", { tab: 2 }, { expectedUpdatedAt: null, baseSha: null }),
    ]);
    expect(created.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const at = (await drafts.get("post:a"))?.updatedAt ?? 0;
    const updated = await Promise.allSettled([
      drafts.save("post:a", { tab: 1 }, { expectedUpdatedAt: at, baseSha: null }),
      drafts.save("post:a", { tab: 2 }, { expectedUpdatedAt: at, baseSha: null }),
    ]);
    expect(updated.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  test("put replaces without a check and keeps the base sha unless given one", async () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    const saved = await drafts.save("about", { v: 1 }, { expectedUpdatedAt: null, baseSha: "s1" });
    const put = await drafts.put("about", { v: 2 });
    expect(put).toBeGreaterThan(saved);
    expect(await drafts.get("about")).toMatchObject({ data: { v: 2 }, baseSha: "s1" });
    await drafts.put("about", { v: 3 }, { baseSha: null });
    expect((await drafts.get("about"))?.baseSha).toBeNull();
    expect(await drafts.put("post:new", { v: 1 }, { baseSha: "s9" })).toBeNumber();
    expect((await drafts.list("post:")).map((d) => d.key)).toEqual(["post:new"]);
    await drafts.delete("about");
    expect(await drafts.get("about")).toBeNull();
  });
});
