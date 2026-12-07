import { describe, expect, test } from "bun:test";
import { nextThemeChoice, parseThemeChoice, resolveDark } from "./theme";

describe("studio theme helpers", () => {
  test("unknown or empty values fall back to auto", () => {
    expect(parseThemeChoice(null)).toBe("auto");
    expect(parseThemeChoice(undefined)).toBe("auto");
    expect(parseThemeChoice("auto")).toBe("auto");
    expect(parseThemeChoice("weird")).toBe("auto");
    expect(parseThemeChoice("light")).toBe("light");
    expect(parseThemeChoice("dark")).toBe("dark");
  });

  test("cycles auto -> light -> dark -> auto", () => {
    expect(nextThemeChoice("auto")).toBe("light");
    expect(nextThemeChoice("light")).toBe("dark");
    expect(nextThemeChoice("dark")).toBe("auto");
  });

  test("resolves dark state from explicit choice or system preference", () => {
    expect(resolveDark("auto", true)).toBe(true);
    expect(resolveDark("auto", false)).toBe(false);
    expect(resolveDark("light", true)).toBe(false);
    expect(resolveDark("dark", false)).toBe(true);
  });
});
