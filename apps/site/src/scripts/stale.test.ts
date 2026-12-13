import { describe, expect, test } from "bun:test";
import { isStale } from "./stale";

describe("stale notices", () => {
  const now = Date.parse("2026-12-13T00:00:00Z");
  test("a post counts as stale only after the given number of days", () => {
    expect(isStale("2025-12-12T00:00:00Z", 365, now)).toBe(true);
    expect(isStale("2025-12-14T00:00:00Z", 365, now)).toBe(false);
    expect(isStale("not a date", 365, now)).toBe(false);
  });
});
