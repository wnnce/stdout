import { describe, expect, test } from "bun:test";
import { INLINE_MATH } from "./input-rules";

/** The formula typing `text` (ending with the closing dollar sign) makes, or null. */
const formula = (text: string) => INLINE_MATH.exec(text)?.[1] ?? null;

describe("inline formula rule", () => {
  test("$latex$ becomes a formula", () => {
    expect(formula("so $x^2$")).toBe("x^2");
    expect(formula("$x$")).toBe("x");
    expect(formula("$a + b$")).toBe("a + b");
  });

  test("prices stay text: no space just inside the dollar signs", () => {
    expect(formula("costs $5 and $")).toBeNull();
    expect(formula("$ x$")).toBeNull();
  });

  test("an escaped or doubled dollar sign does not open one", () => {
    expect(formula("\\$5$")).toBeNull();
    expect(formula("a \\$")).toBeNull();
    expect(formula("$$x$")).toBeNull();
  });
});
