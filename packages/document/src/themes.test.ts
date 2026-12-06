import { describe, expect, test } from "bun:test";
import { resolveTheme, themeCss } from "./themes";

describe("themes", () => {
  test("resolves tokens from a Shiki theme", async () => {
    const theme = await resolveTheme("catppuccin-mocha");
    expect(theme.type).toBe("dark");
    expect(theme.tokens.canvas).toBe("#1e1e2e");
    expect(theme.tokens["red-solid"]).toBe("#f38ba8");
    expect(theme.tokens["purple-solid"]).toBe("#f5c2e7");
    expect(theme.tokens["orange-solid"]).toContain("color-mix");
  });

  test("falls back to a default palette without ANSI colors", async () => {
    const theme = await resolveTheme("one-light");
    expect(theme.type).toBe("light");
    expect(theme.tokens["blue-solid"]).toBe("#0969da");
  });

  test("rejects unknown themes", async () => {
    await expect(resolveTheme("nope")).rejects.toThrow("Unknown Shiki theme");
  });

  test("theme css, at the root or scoped", async () => {
    const themes = [await resolveTheme("github-light"), await resolveTheme("rose-pine")];
    const css = themeCss(themes);
    expect(css).toContain(':root[data-theme="github-light"]{--tk-canvas:#fff;');
    expect(css).not.toContain("shiki");
    expect(themeCss(themes, ".preview")).toContain('.preview[data-theme="rose-pine"]{');
  });
});
