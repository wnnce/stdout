import { describe, expect, test } from "bun:test";
import path from "node:path";
import { CONTAINERS, cn, FONT_SIZES, SPACINGS } from "./cn";

const TOKENS = path.join(import.meta.dir, "../../../../../packages/styles/theme.css");

/** Names declared as `--<prefix>-<name>:` in the shared theme.css, ignoring `--line-height` companions. */
async function tokenNames(prefix: string): Promise<string[]> {
  const css = await Bun.file(TOKENS).text();
  const names = new Set<string>();
  for (const match of css.matchAll(new RegExp(`--${prefix}-([a-z0-9-]+):`, "g"))) {
    const name = match[1];
    if (name && !name.endsWith("--line-height") && !name.includes("--")) names.add(name);
  }
  return [...names].sort();
}

describe("cn", () => {
  test("font sizes do not override text colors", () => {
    // Separate arguments: Prettier's Tailwind plugin reorders classes inside one string.
    expect(cn("text-body", "text-fg").split(" ").sort()).toEqual(["text-body", "text-fg"]);
    expect(cn("text-fg", "text-body").split(" ").sort()).toEqual(["text-body", "text-fg"]);
  });

  test("later classes of the same kind win", () => {
    expect(cn("text-small", "text-body")).toBe("text-body");
    expect(cn("text-fg", "text-fg-muted")).toBe("text-fg-muted");
    expect(cn("h-control", "h-control-sm")).toBe("h-control-sm");
    expect(cn("max-w-reading", "max-w-page")).toBe("max-w-page");
  });

  test("registered names match tokens.css", async () => {
    expect([...FONT_SIZES].sort()).toEqual(await tokenNames("text"));
    expect([...SPACINGS].sort()).toEqual(await tokenNames("spacing"));
    expect([...CONTAINERS].sort()).toEqual(await tokenNames("container"));
  });
});
