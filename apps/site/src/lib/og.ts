/**
 * Open Graph cards (1200×630 PNG) drawn at build time with satori and resvg. Latin text uses
 * JetBrains Mono; Chinese uses Noto Sans SC, loading only the unicode-range chunks of the
 * Fontsource package that the card's text needs.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori, { type Font } from "satori";
import type { ResolvedTheme } from "@blog/document/themes";
import { siteEnv } from "./env";

const require = createRequire(import.meta.url);
const monoPath =
  require.resolve("@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf");
const cjkDir = dirname(require.resolve("@fontsource/noto-sans-sc/700.css"));

let mono: Buffer | undefined;

interface Chunk {
  file: string;
  ranges: [number, number][];
}

let chunks: Chunk[] | undefined;

function cjkChunks(): Chunk[] {
  if (chunks) return chunks;
  const css = readFileSync(join(cjkDir, "700.css"), "utf8");
  chunks = [];
  for (const block of css.split("@font-face").slice(1)) {
    const file = /url\(\.\/(files\/[^)]+?\.woff)\)/.exec(block)?.[1];
    const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
    if (!file || !range) continue;
    const ranges = range.split(",").map((part): [number, number] => {
      const [from, to] = part.trim().replace("U+", "").split("-");
      const start = Number.parseInt(from ?? "0", 16);
      return [start, to ? Number.parseInt(to, 16) : start];
    });
    chunks.push({ file, ranges });
  }
  return chunks;
}

const fileCache = new Map<string, Buffer>();

/** Fonts for a card's text; each CJK chunk gets its own family name, listed after the Latin one. */
export function fontsFor(text: string): { fonts: Font[]; family: string } {
  mono ??= readFileSync(monoPath);
  const fonts: Font[] = [{ name: "JetBrains Mono", data: mono, weight: 400, style: "normal" }];
  const codes = new Set([...text].map((ch) => ch.codePointAt(0) ?? 0).filter((c) => c > 0x2e7f));
  const families = ["JetBrains Mono"];
  for (const [index, chunk] of cjkChunks().entries()) {
    if (![...codes].some((c) => chunk.ranges.some(([a, b]) => c >= a && c <= b))) continue;
    let data = fileCache.get(chunk.file);
    if (!data) {
      data = readFileSync(join(cjkDir, chunk.file));
      fileCache.set(chunk.file, data);
    }
    // Satori keeps one font per family name, so every chunk is its own family.
    const name = `Noto Sans SC ${index}`;
    families.push(name);
    fonts.push({ name, data, weight: 700, style: "normal" });
  }
  return { fonts, family: families.map((f) => `"${f}"`).join(", ") };
}

/** Mixes two hex colors (`#rgb` or `#rrggbb`); returns `a` unchanged for anything else. */
export function blend(a: string, b: string, weight: number): string {
  const parse = (hex: string) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
    if (!m?.[1]) return null;
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  };
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return a;
  const mixed = x.map((v, i) => Math.round(v * weight + (y[i] ?? 0) * (1 - weight)));
  return `#${mixed.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

type Node = { type: string; props: Record<string, unknown> };
const el = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({
  type,
  props: { style, children },
});

/** Satori cannot resolve `color-mix()`, so cards use only the raw theme colors. */
export interface CardInput {
  site: string;
  title: string;
  footer: string;
  theme: ResolvedTheme;
}

/**
 * A card as PNG. Drawing the SVG takes about a millisecond, turning it into a PNG about fifty, so
 * PNGs are kept in `cacheDir` under the SHA-256 of their SVG: a card whose title, theme, fonts
 * or design did not change is not rasterized again, across builds too.
 */
export async function renderCard(
  input: CardInput,
  cacheDir: string = siteEnv().ogCacheDir,
): Promise<Uint8Array<ArrayBuffer>> {
  const svg = await cardSvg(input);
  const file = join(cacheDir, `${createHash("sha256").update(svg).digest("hex")}.png`);
  try {
    return new Uint8Array(readFileSync(file));
  } catch {
    const png = new Uint8Array(new Resvg(svg).render().asPng());
    mkdirSync(cacheDir, { recursive: true });
    // Write then rename, so a cache file is always whole.
    const partial = `${file}.${process.pid}.tmp`;
    writeFileSync(partial, png);
    renameSync(partial, file);
    return png;
  }
}

async function cardSvg({ site, title, footer, theme }: CardInput): Promise<string> {
  const { fonts, family } = fontsFor(`${site}${title}${footer}`);
  const bg = theme.tokens.canvas ?? "#000";
  const fg = theme.tokens.fg ?? "#fff";
  const accent = theme.tokens.accent ?? fg;
  const tree = el(
    "div",
    {
      // Satori defaults to content-box: with padding, 100% would overflow the canvas.
      boxSizing: "border-box",
      width: "100%",
      height: "100%",
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: "64px 72px",
      backgroundColor: bg,
      color: fg,
      fontFamily: family,
      borderLeft: `16px solid ${accent}`,
    },
    [
      el("div", { display: "flex", fontSize: 32, color: accent }, `~/${site}_`),
      el(
        "div",
        {
          display: "flex",
          fontSize: title.length > 40 ? 56 : 68,
          fontWeight: 700,
          lineHeight: 1.25,
        },
        title,
      ),
      // The muted token is a CSS color-mix(), which satori cannot read, so mix by hand.
      el("div", { display: "flex", fontSize: 28, color: blend(fg, bg, 0.65) }, footer),
    ],
  );
  return satori(tree as unknown as Parameters<typeof satori>[0], {
    width: 1200,
    height: 630,
    fonts,
  });
}
