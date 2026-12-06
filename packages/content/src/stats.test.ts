import { describe, expect, test } from "bun:test";
import { activityByDay, heatmap, monthGrid, shiftMonth } from "./stats";

describe("activity", () => {
  test("counts posts and notes per day in the time zone", () => {
    const days = activityByDay(
      [
        { kind: "post", date: "2026-12-05T17:00:00Z" },
        { kind: "note", date: "2026-12-05T15:00:00Z" },
        { kind: "note", date: "2026-12-05T16:30:00Z" },
      ],
      "Asia/Shanghai",
    );
    expect(days.get("2026-12-05")).toEqual({ posts: 0, notes: 1 });
    expect(days.get("2026-12-06")).toEqual({ posts: 1, notes: 1 });
  });

  test("heatmap ends on the given day, Monday first", () => {
    // 2026-12-06 is a Sunday.
    const map = heatmap(new Map([["2026-12-06", { posts: 1, notes: 2 }]]), "2026-12-06", 2);
    expect(map.weeks).toHaveLength(2);
    expect(map.weeks[0]?.[0]?.date).toBe("2026-11-23");
    expect(map.weeks[1]?.[6]).toEqual({ date: "2026-12-06", posts: 1, notes: 2, level: 2 });
    expect(map.total).toEqual({ posts: 1, notes: 2 });
    expect(map.months.map((m) => m.month)).toEqual(["2026-11", "2026-12"]);
  });

  test("days after the end are empty", () => {
    // 2026-12-02 is a Wednesday.
    const map = heatmap(new Map(), "2026-12-02", 1);
    expect(map.weeks[0]?.slice(3)).toEqual([null, null, null, null]);
  });
});

describe("calendar", () => {
  test("month grid covers whole weeks", () => {
    const weeks = monthGrid("2026-12");
    expect(weeks[0]?.[0]).toEqual({ date: "2026-11-30", inMonth: false });
    expect(weeks.at(-1)?.at(-1)).toEqual({ date: "2027-01-03", inMonth: false });
    expect(weeks.flat().filter((d) => d.inMonth)).toHaveLength(31);
  });

  test("shiftMonth crosses years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});
