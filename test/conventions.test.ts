/**
 * Source rules that keep the design system whole: colors and font sizes come from tokens, and
 * only the studio's `components/ui/` builds overlays (the site uses native <dialog>). See
 * `docs/references/frontend.md` for the full list of enforced rules.
 */
import { describe, expect, test } from "bun:test";
import { read, sourceFiles } from "./source";

const TAILWIND_PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const COLOR_UTILITIES =
  "bg|text|border|ring|fill|stroke|from|to|via|outline|divide|decoration|shadow|placeholder|caret|accent";

interface Rule {
  name: string;
  pattern: RegExp;
  /** Path prefixes where the pattern is allowed. */
  allowedIn?: string[];
  /** Only these extensions are checked. */
  only?: string[];
}

export const RULES: Rule[] = [
  { name: "arbitrary font size", pattern: /\btext-\[\d*\.?\d+(px|rem|em)\]/ },
  {
    name: "arbitrary color",
    pattern: new RegExp(`\\b(${COLOR_UTILITIES})-\\[(#|rgb|hsl|oklch|var\\()`),
  },
  {
    // The default palette is cleared by @blog/styles/theme.css, so these classes do nothing.
    name: "default palette color",
    pattern: new RegExp(`\\b(${COLOR_UTILITIES})-(${TAILWIND_PALETTE})-\\d{2,3}\\b`),
  },
  {
    name: "hand-made overlay",
    pattern: /\bfixed inset-0\b/,
    allowedIn: ["apps/studio/src/client/components/ui/"],
  },
  {
    // Colors in stylesheets come from tokens; literal colors belong to the token files only.
    name: "literal color in CSS",
    pattern: /:\s*[^;]*(#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\()/i,
    only: [".css"],
    allowedIn: ["apps/studio/src/client/styles/tokens.css", "packages/styles/code.css"],
  },
];

export function violations(file: string, source: string): string[] {
  const found: string[] = [];
  for (const rule of RULES) {
    if (rule.allowedIn?.some((prefix) => file.startsWith(prefix))) continue;
    if (rule.only && !rule.only.some((ext) => file.endsWith(ext))) continue;
    source.split("\n").forEach((line, index) => {
      if (rule.pattern.test(line)) found.push(`${file}:${index + 1} ${rule.name}: ${line.trim()}`);
    });
  }
  return found;
}

describe("source conventions", () => {
  test("every rule catches what it is for", () => {
    expect(violations("apps/site/src/A.astro", '<p class="text-[11px]" />')).toHaveLength(1);
    expect(violations("apps/site/src/A.astro", '<p class="bg-[#fff]" />')).toHaveLength(1);
    expect(violations("apps/studio/src/x.tsx", '<p className="text-[var(--x)]" />')).toHaveLength(
      1,
    );
    expect(violations("apps/site/src/A.astro", '<p class="text-gray-500" />')).toHaveLength(1);
    expect(violations("apps/studio/src/x.tsx", '<p className="hover:bg-blue-50" />')).toHaveLength(
      1,
    );
    expect(violations("apps/site/src/A.astro", '<div class="fixed inset-0" />')).toHaveLength(1);
    expect(
      violations(
        "apps/studio/src/client/components/ui/Dialog.tsx",
        '<div className="fixed inset-0" />',
      ),
    ).toEqual([]);
    expect(violations("apps/site/src/styles/global.css", "  color: #fff;")).toHaveLength(1);
    expect(violations("apps/site/src/styles/global.css", "  color: var(--color-fg);")).toEqual([]);
    // Token names and layout arbitrary values are fine.
    expect(
      violations("apps/site/src/A.astro", '<p class="bg-blue-soft text-red-text text-body" />'),
    ).toEqual([]);
    expect(
      violations("apps/site/src/A.astro", '<div class="max-w-[60ch] grid-cols-[auto_1fr]" />'),
    ).toEqual([]);
  });

  test("the source follows them", async () => {
    const found: string[] = [];
    for (const file of await sourceFiles()) {
      if (file.endsWith(".test.ts")) continue;
      found.push(...violations(file, await read(file)));
    }
    expect(found).toEqual([]);
  });
});
