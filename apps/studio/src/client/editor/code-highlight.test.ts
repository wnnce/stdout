import { describe, expect, test } from "bun:test";
import { tokenRanges } from "./code-highlight";

describe("code highlighting in the editor", () => {
  test("token ranges are offsets into the code, with speed-highlight's token types", async () => {
    const code = 'const answer = 42; // done\nlet s = "x";';
    const ranges = await tokenRanges(code, "js");
    const text = (type: string) =>
      ranges.filter((r) => r.type === type).map((r) => code.slice(r.from, r.to));
    expect(text("kwd")).toEqual(expect.arrayContaining(["const", "let"]));
    expect(text("num")).toEqual(["42"]);
    // A line comment runs to the end of its line, newline included.
    expect(text("cmnt")).toEqual(["// done\n"]);
    expect(text("str")).toEqual(['"x"']);
    // Ordered and never overlapping.
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i]?.from).toBeGreaterThanOrEqual(ranges[i - 1]?.to ?? 0);
    }
  });
});
