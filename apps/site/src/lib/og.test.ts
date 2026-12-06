import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveTheme } from "@blog/document/themes";
import { blend, fontsFor, renderCard } from "./og";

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

test("cards are rasterized once per design and served from the cache after", async () => {
  const dir = await mkdtemp(join(tmpdir(), "og-cache-"));
  try {
    const theme = await resolveTheme("github-light");
    const card = { site: "blog.test", title: "你好", footer: "2026-12-06", theme };
    const first = await renderCard(card, dir);
    expect([...first.slice(1, 4)]).toEqual([0x50, 0x4e, 0x47]); // "PNG"
    expect(await readdir(dir)).toHaveLength(1);
    expect(await renderCard(card, dir)).toEqual(first);
    expect(await readdir(dir)).toHaveLength(1);
    // A different title is a different SVG, so a different file.
    await renderCard({ ...card, title: "再见" }, dir);
    expect(await readdir(dir)).toHaveLength(2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
