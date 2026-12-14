/**
 * Boundaries between packages and apps (see the design, §5 and §12.2):
 *
 *   @blog/styles  <-  @blog/document  <-  @blog/content  <-  apps/site, apps/studio
 *   @blog/crypto (Web Crypto only)    <-  apps/site, apps/studio
 *
 * plus: browser code (site scripts, studio client, crypto) never uses Node built-ins or the
 * environment; the site ships no React; the studio's client and server only meet over HTTP (the
 * client's types are generated from the server's contracts). The studio server's own layers are
 * checked by `studioServerViolations` in `./layers.ts`, and nothing its Workers entry reaches may
 * use Bun. The deploy action (`deploy/`) stands alone: it imports no workspace package, it only
 * runs the apps' builds.
 */
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import { SERVER_ROOT, studioServerViolations } from "./layers";
import { importsOf, ROOT, read, sourceFiles } from "./source";

interface Area {
  name: string;
  prefix: string;
  /** Workspace packages it may import. */
  packages: string[];
  /** Third-party packages it must not import (prefix match). */
  forbidden?: string[];
  /** Runs in the browser: no `node:` imports, no `process.env`. */
  browser?: boolean;
  /** Relative imports must stay inside these prefixes. */
  within?: string[];
}

/** The editor's packages: only the studio client uses them. */
const ONLY_IN_EDITOR = [
  "react",
  "prosemirror-model",
  "prosemirror-state",
  "prosemirror-view",
  "prosemirror-tables",
];

const AREAS: Area[] = [
  { name: "crypto", prefix: "packages/crypto/", packages: [], browser: true },
  { name: "document", prefix: "packages/document/", packages: [], forbidden: ONLY_IN_EDITOR },
  {
    name: "content",
    prefix: "packages/content/",
    packages: ["@blog/document"],
    forbidden: ["react"],
  },
  {
    name: "site scripts",
    prefix: "apps/site/src/scripts/",
    packages: ["@blog/crypto"],
    browser: true,
    within: ["apps/site/src/scripts/"],
  },
  {
    name: "site",
    prefix: "apps/site/",
    packages: ["@blog/document", "@blog/content", "@blog/crypto", "@blog/styles"],
    forbidden: ONLY_IN_EDITOR,
  },
  {
    name: "studio client",
    prefix: "apps/studio/src/client/",
    packages: ["@blog/document", "@blog/content", "@blog/crypto", "@blog/styles"],
    browser: true,
    within: ["apps/studio/src/client/"],
  },
  {
    name: "studio server",
    prefix: "apps/studio/src/server/",
    packages: ["@blog/document", "@blog/content", "@blog/crypto"],
    forbidden: ONLY_IN_EDITOR,
    within: ["apps/studio/src/server/"],
  },
  {
    name: "studio",
    prefix: "apps/studio/",
    packages: ["@blog/document", "@blog/content", "@blog/crypto", "@blog/styles"],
  },
  { name: "deploy", prefix: "deploy/", packages: [], within: ["deploy/"] },
];

/**
 * Package entry points that pull build-time libraries (Shiki theme data, speed-highlight, KaTeX,
 * beautiful-mermaid, the
 * filesystem) into a bundle. Browser code may import their types, never their values.
 */
const HEAVY_ENTRIES = [
  "@blog/document",
  "@blog/document/render",
  "@blog/document/themes",
  "@blog/content",
];

/** Value (non-type) import specifiers. */
function valueImports(source: string): string[] {
  const specs: string[] = [];
  for (const match of source.matchAll(/^\s*import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)) {
    if (match[1]) specs.push(match[1]);
  }
  return specs;
}

/** Files that may use Node in a browser area: build-time loaders and tests. */
const NODE_ALLOWED = [/\.test\.ts$/];

function areaOf(file: string): Area | undefined {
  return AREAS.find((area) => file.startsWith(area.prefix));
}

export function violations(file: string, source: string): string[] {
  const area = areaOf(file);
  if (!area) return [];
  const found: string[] = [];
  const nodeOk = NODE_ALLOWED.some((pattern) => pattern.test(file));
  for (const spec of importsOf(source)) {
    if (spec.startsWith(".")) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
      if (area.within && !area.within.some((prefix) => target.startsWith(prefix))) {
        found.push(`${file}: ${area.name} must not import ${target}`);
      }
      continue;
    }
    if (spec.startsWith("@blog/")) {
      const name = spec.split("/").slice(0, 2).join("/");
      if (!area.packages.includes(name))
        found.push(`${file}: ${area.name} must not import ${name}`);
      if (area.browser && spec === "@blog/content/load") {
        found.push(`${file}: browser code must not import the filesystem loader`);
      }
      continue;
    }
    if (area.forbidden?.some((pkg) => spec === pkg || spec.startsWith(`${pkg}/`))) {
      found.push(`${file}: ${area.name} must not import ${spec}`);
    }
    if (area.browser && !nodeOk && (spec.startsWith("node:") || spec === "bun")) {
      found.push(`${file}: browser code must not import ${spec}`);
    }
  }
  if (area.browser && !nodeOk) {
    for (const spec of valueImports(source)) {
      if (HEAVY_ENTRIES.includes(spec)) {
        found.push(`${file}: browser code must not import values from ${spec} (use a subpath)`);
      }
    }
  }
  if (area.browser && !nodeOk && /\bprocess\.env\b/.test(source)) {
    found.push(`${file}: browser code must not read process.env`);
  }
  return found;
}

describe("architecture", () => {
  test("the checker catches what it is for", () => {
    expect(violations("packages/document/src/a.ts", 'import x from "@blog/content";')).toHaveLength(
      1,
    );
    expect(violations("packages/crypto/src/a.ts", 'import { x } from "node:fs";')).toHaveLength(1);
    expect(violations("packages/crypto/src/a.test.ts", 'import { x } from "node:fs";')).toEqual([]);
    expect(
      violations("apps/site/src/pages/a.astro", 'import { useState } from "react";'),
    ).toHaveLength(1);
    expect(
      violations("apps/site/src/scripts/a.ts", 'import { x } from "../lib/content";'),
    ).toHaveLength(1);
    expect(violations("apps/site/src/scripts/a.ts", "const a = process.env.X;")).toHaveLength(1);
    expect(
      violations("apps/studio/src/client/a.tsx", 'import { db } from "../server/db";'),
    ).toHaveLength(1);
    expect(
      violations("apps/studio/src/client/a.tsx", 'import { x } from "@blog/content/load";'),
    ).toHaveLength(1);
    expect(
      violations("apps/studio/src/server/a.ts", 'import { A } from "../client/A";'),
    ).toHaveLength(1);
    expect(violations("apps/site/src/lib/a.ts", 'import { x } from "@blog/content/load";')).toEqual(
      [],
    );
    expect(
      violations("apps/studio/src/client/a.tsx", 'import { plainText } from "@blog/document";'),
    ).toHaveLength(1);
    expect(
      violations("apps/studio/src/client/a.tsx", 'import type { Doc } from "@blog/document";'),
    ).toEqual([]);
    expect(
      violations("apps/studio/src/client/a.tsx", 'import { x } from "@blog/document/text";'),
    ).toEqual([]);
  });

  test("the source respects the boundaries", async () => {
    const found: string[] = [];
    for (const file of await sourceFiles("{apps,packages,deploy}/**/*.{ts,tsx,astro}")) {
      if (file.endsWith(".d.ts")) continue;
      found.push(...violations(file, await read(file)));
    }
    expect(found).toEqual([]);
  });
});

describe("studio server layers", () => {
  const rules = (files: Record<string, string>) =>
    studioServerViolations(files).map((v) => `${v.file}: ${v.rule}`);

  test("a layer may import its own and lower layers", () => {
    expect(
      rules({
        "domain/errors.ts": "",
        "platform/drafts.ts": 'import { x } from "../domain/errors";',
        "services/posts.ts": 'import { x } from "../platform/drafts";',
        "http/routes/posts.ts": 'import { x } from "../../services/posts";',
        "http/app.ts": 'import type { Logger } from "../platform/logger";',
        "main.ts": 'import { x } from "./http/app";\nimport { y } from "./platform/drafts";',
      }),
    ).toEqual([]);
  });

  test("the checker reports what it is for", () => {
    expect(
      rules({
        "platform/drafts.ts": 'import { x } from "../services/posts";',
        "services/posts.ts": "",
        "http/routes/posts.ts": 'import { x } from "../../platform/drafts";',
        "services/media.ts": 'await fetch("https://s3.test");\nconsole.log("x");',
        "services/a.ts": 'import { x } from "./b";',
        "services/b.ts": 'import { x } from "./a";',
        "services/a.test.ts": 'import { x } from "../main";',
      }),
    ).toEqual([
      "platform/drafts.ts: platform must not import services",
      "http/routes/posts.ts: routes and contracts reach the platform only through services",
      "services/media.ts: outbound HTTP goes through the platform",
      "services/media.ts: log through the injected Logger, not the console",
      "services/a: cycle: services/a -> services/b -> services/a",
    ]);
  });

  test("the studio server keeps its layers", async () => {
    const files: Record<string, string> = {};
    for (const file of await sourceFiles(`${SERVER_ROOT}**/*.ts`)) {
      files[file.slice(SERVER_ROOT.length)] = await read(file);
    }
    expect(Object.keys(files).length).toBeGreaterThan(20);
    expect(studioServerViolations(files)).toEqual([]);
  });
});

/** The source file a relative import points to (`./x` is `./x.ts` or `./x/index.ts`). */
function resolveImport(from: string, spec: string): string {
  const base = path.join(path.dirname(from), spec);
  const file = [`${base}.ts`, `${base}/index.ts`, base].find((f) => existsSync(path.join(ROOT, f)));
  if (!file) throw new Error(`${from}: cannot resolve ${spec}`);
  return file;
}

describe("studio on Workers", () => {
  test("nothing the Worker entry imports uses Bun", async () => {
    const seen = new Set<string>();
    const problems: string[] = [];
    const visit = async (file: string): Promise<void> => {
      if (seen.has(file)) return;
      seen.add(file);
      const source = await read(file);
      if (/\bBun\.[A-Za-z]/.test(source)) problems.push(`${file}: uses the Bun global`);
      for (const spec of importsOf(source)) {
        if (spec.startsWith("bun:")) problems.push(`${file}: imports ${spec}`);
        if (spec.startsWith(".")) await visit(resolveImport(file, spec));
      }
    };
    await visit(`${SERVER_ROOT}worker.ts`);
    expect(seen.size).toBeGreaterThan(20);
    expect(problems).toEqual([]);
  });
});
