import { expect, test } from "bun:test";
import { blend, fontsFor } from "./og";

test("cards load Chinese font chunks only for the characters they show", () => {
  const latin = fontsFor("Hello, world");
  expect(latin.family).toBe('"JetBrains Mono"');
  const chinese = fontsFor("你好 world");
  expect(chinese.family).toStartWith('"JetBrains Mono", "Noto Sans SC ');
  expect(chinese.fonts.length).toBeGreaterThan(1);
  expect(chinese.fonts.length).toBeLessThan(10);
});

test("colors are mixed by hand (satori cannot read color-mix)", () => {
  expect(blend("#ffffff", "#000000", 0.5)).toBe("#808080");
  expect(blend("#fff", "#000", 1)).toBe("#ffffff");
  expect(blend("var(--x)", "#000", 0.5)).toBe("var(--x)");
});
