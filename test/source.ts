/** Source files the convention tests look at, relative to the repository root. */
import path from "node:path";

export const ROOT = path.resolve(import.meta.dir, "..");

const IGNORED = /(^|\/)(node_modules|dist|\.astro|drizzle)\//;

export async function sourceFiles(
  pattern = "{apps,packages}/**/*.{ts,tsx,astro,css}",
): Promise<string[]> {
  const files: string[] = [];
  for await (const file of new Bun.Glob(pattern).scan({ cwd: ROOT, dot: false })) {
    if (!IGNORED.test(file)) files.push(file);
  }
  return files.sort();
}

export function read(file: string): Promise<string> {
  return Bun.file(path.join(ROOT, file)).text();
}

/** Import specifiers in TS, TSX and Astro sources (static, dynamic and side-effect imports). */
export function importsOf(source: string): string[] {
  const specs: string[] = [];
  const pattern =
    /(?:import|export)\s[^"';]*?from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']|@import\s+["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) {
    const spec = match[1] ?? match[2] ?? match[3] ?? match[4];
    if (spec) specs.push(spec);
  }
  return specs;
}
