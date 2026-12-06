/**
 * The studio server's layers. A file may import from its own layer or a lower one; the files
 * at the top (`main.ts`, the composition root, and `testing.ts`) put everything together.
 *
 *   domain  <-  platform  <-  services  <-  http  <-  main.ts / testing.ts
 *
 * plus: routes and contracts reach the platform only through services; modules do not depend
 * on each other in a cycle; outbound HTTP (`fetch`) stays in the platform; only the logger
 * writes to the console.
 */
import path from "node:path";
import { importsOf } from "./source";

export const SERVER_ROOT = "apps/studio/src/server/";

/** The layers, lowest first. */
export const LAYERS = ["domain", "platform", "services", "http"] as const;

export interface Violation {
  readonly file: string;
  readonly rule: string;
}

/** The layer index of a path relative to the server root; top files rank above every layer. */
function rank(rel: string): number {
  if (!rel.includes("/")) return LAYERS.length;
  return LAYERS.indexOf(rel.split("/")[0] as (typeof LAYERS)[number]);
}

/** The unit cycles are checked between: `domain`, a top file, or `<layer>/<module>`. */
function unitOf(rel: string): string {
  const parts = rel.replace(/\.tsx?$/, "").split("/");
  const [top, second] = parts;
  if (top === "domain" || parts.length === 1 || second === undefined) return top ?? rel;
  return `${top}/${second}`;
}

/** Files that may run code the rules keep out of the layers. */
const FETCH_ALLOWED = "platform/";
const CONSOLE_ALLOWED = ["platform/logger.ts"];
const FETCH_CALL = /(?:^|[^.\w$])fetch\s*\(/m;
const CONSOLE_CALL = /\bconsole\.\w+\s*\(/;

/**
 * Violations in the studio server, given its files as `{ path relative to SERVER_ROOT: source }`.
 * Tests are not checked: they may reach into any layer.
 */
export function studioServerViolations(files: Readonly<Record<string, string>>): Violation[] {
  const violations: Violation[] = [];
  const edges = new Map<string, Set<string>>();
  for (const [rel, source] of Object.entries(files)) {
    if (rel.endsWith(".test.ts")) continue;
    const report = (rule: string) => violations.push({ file: rel, rule });
    for (const spec of importsOf(source)) {
      if (!spec.startsWith(".")) continue;
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      if (target.startsWith("..")) continue;
      const [fromTop] = rel.split("/");
      const [toTop] = target.split("/");
      if (rank(target) > rank(rel)) {
        report(`${fromTop} must not import ${toTop === target ? target : toTop}`);
      } else if (/^http\/(routes|contracts)\//.test(rel) && toTop === "platform") {
        report("routes and contracts reach the platform only through services");
      }
      const from = unitOf(rel);
      const to = unitOf(target);
      if (from !== to) edges.set(from, (edges.get(from) ?? new Set()).add(to));
    }
    if (!rel.startsWith(FETCH_ALLOWED) && FETCH_CALL.test(source)) {
      report("outbound HTTP goes through the platform");
    }
    if (!CONSOLE_ALLOWED.includes(rel) && CONSOLE_CALL.test(source)) {
      report("log through the injected Logger, not the console");
    }
  }
  for (const cycle of cyclesOf(edges)) {
    violations.push({ file: cycle[0] ?? "", rule: `cycle: ${cycle.join(" -> ")}` });
  }
  return violations;
}

/**
 * Each import cycle once, as the units along it from its smallest unit back to it. Paths only
 * continue to units greater than the start, so a cycle is found from its smallest unit alone.
 */
function cyclesOf(edges: ReadonlyMap<string, ReadonlySet<string>>): string[][] {
  const cycles: string[][] = [];
  const visit = (start: string, node: string, trail: readonly string[]) => {
    for (const next of [...(edges.get(node) ?? [])].sort()) {
      if (next === start) cycles.push([...trail, start]);
      else if (next > start && !trail.includes(next)) visit(start, next, [...trail, next]);
    }
  };
  for (const start of [...edges.keys()].sort()) visit(start, start, [start]);
  return cycles;
}
