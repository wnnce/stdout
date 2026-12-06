import { describe, expect, test } from "bun:test";
import { ErrorCode } from "../domain/errors";
import { openDb } from "./db/client";
import { Drafts } from "./drafts";

/** A clock frozen at one instant: timestamps must still increase. */
const frozen = () => new Date("2026-12-06T00:00:00Z");

describe("drafts", () => {
  test("saves need the timestamp of the last save", () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    const first = drafts.save("post:a", { v: 1 }, { expectedUpdatedAt: null, baseSha: "s1" });
    expect(() =>
      drafts.save("post:a", { v: 2 }, { expectedUpdatedAt: null, baseSha: null }),
    ).toThrow(expect.objectContaining({ code: ErrorCode.DRAFT_CONFLICT }));
    const second = drafts.save("post:a", { v: 2 }, { expectedUpdatedAt: first, baseSha: null });
    // Same millisecond, still a new timestamp; the base sha of the first save is kept.
    expect(second).toBeGreaterThan(first);
    expect(drafts.get("post:a")).toMatchObject({
      data: { v: 2 },
      baseSha: "s1",
      updatedAt: second,
    });
  });

  test("put replaces without a check and keeps the base sha unless given one", () => {
    const drafts = new Drafts(openDb(":memory:"), frozen);
    drafts.save("about", { v: 1 }, { expectedUpdatedAt: null, baseSha: "s1" });
    drafts.put("about", { v: 2 });
    expect(drafts.get("about")?.baseSha).toBe("s1");
    drafts.put("about", { v: 3 }, { baseSha: null });
    expect(drafts.get("about")?.baseSha).toBeNull();
    drafts.save("post:b", {}, { expectedUpdatedAt: null, baseSha: null });
    expect(drafts.list("post:").map((d) => d.key)).toEqual(["post:b"]);
    drafts.delete("about");
    expect(drafts.get("about")).toBeNull();
  });
});
