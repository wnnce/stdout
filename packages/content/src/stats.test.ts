import { describe, expect, test } from "bun:test";
import { activityByDay, heatmap, monthGrid, shiftMonth } from "./stats";

describe("activity", () => {
  test("counts creation and every edit on the site's local date", () => {
    const days = activityByDay(
      [
        {
          createdAt: "2026-12-05T15:00:00Z",
          editHistory: ["2026-12-05T15:30:00Z", "2026-12-05T16:30:00Z"],
        },
        {
          createdAt: "2026-12-05T17:00:00Z",
          editHistory: ["2026-12-05T18:00:00Z", "2026-12-05T18:00:00Z"],
        },
      ],
      "Asia/Shanghai",
    );
    expect(days.get("2026-12-05")).toEqual({ created: 1, edited: 1 });
    expect(days.get("2026-12-06")).toEqual({ created: 1, edited: 3 });
  });

  test("the heatmap starts on Monday and totals only the days in its window", () => {
    const map = heatmap(
      new Map([
        ["2026-11-22", { created: 1, edited: 2 }],
        ["2026-11-23", { created: 0, edited: 1 }],
        ["2026-12-02", { created: 1, edited: 2 }],
        ["2026-12-03", { created: 1, edited: 3 }],
      ]),
      "2026-12-02",
      2,
    );
    expect(map.weeks).toHaveLength(2);
    expect(map.weeks[0]?.[0]).toEqual({ date: "2026-11-23", created: 0, edited: 1, level: 1 });
    expect(map.weeks[1]?.[2]).toEqual({ date: "2026-12-02", created: 1, edited: 2, level: 2 });
    expect(map.weeks[1]?.slice(3)).toEqual([null, null, null, null]);
    expect(map.total).toEqual({ created: 1, edited: 3 });
    expect(map.months.map((m) => m.month)).toEqual(["2026-11", "2026-12"]);
  });

  test("the color levels use the sum of creations and edits", () => {
    const days = new Map([
      ["2026-11-30", { created: 0, edited: 1 }],
      ["2026-12-01", { created: 1, edited: 1 }],
      ["2026-12-02", { created: 1, edited: 2 }],
      ["2026-12-03", { created: 1, edited: 3 }],
      ["2026-12-04", { created: 2, edited: 3 }],
      ["2026-12-05", { created: 2, edited: 4 }],
    ]);
    const map = heatmap(days, "2026-12-06", 1);
    expect(map.weeks[0]?.map((day) => day?.level)).toEqual([1, 2, 2, 3, 3, 4, 0]);
  });

  test("empty content still shows 53 weeks with zero activity", () => {
    const map = heatmap(activityByDay([], "UTC"), "2026-12-06");
    expect(map.weeks).toHaveLength(53);
    expect(map.weeks.flat().every((day) => day?.level === 0)).toBe(true);
    expect(map.total).toEqual({ created: 0, edited: 0 });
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
