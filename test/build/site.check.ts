/**
 * Checks on the built site (`apps/site/dist`), run by `bun run test:dist` after `bun run build`:
 * SEO tags on every page, no plaintext of locked posts anywhere, and a JS budget per page.
 */
import { describe, expect, test } from "bun:test";
import path from "node:path";
import { loadContent } from "@blog/content/load";
import { plainText } from "@blog/document/text";
import { NOTES_PER_PAGE } from "../../apps/site/src/lib/paging";
import { ROOT } from "../source";

const DIST = path.join(ROOT, "apps/site/dist");
/** Page JavaScript budget in bytes after gzip, excluding the on-demand Pagefind bundle. */
const JS_BUDGET = 30 * 1024;

async function files(pattern: string): Promise<string[]> {
  const out: string[] = [];
  for await (const file of new Bun.Glob(pattern).scan({ cwd: DIST })) out.push(file);
  return out.sort();
}

const text = (file: string) => Bun.file(path.join(DIST, file)).text();

function meta(html: string, attr: "name" | "property", key: string): string | null {
  const match = new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`).exec(html);
  return match?.[1] ?? null;
}

describe("built site", () => {
  test("every page has its SEO tags", async () => {
    const problems: string[] = [];
    for (const file of await files("**/*.html")) {
      const html = await text(file);
      const missing = [
        !/<title>[^<]+<\/title>/.test(html) && "title",
        !meta(html, "name", "description") && "description",
        !/<link rel="canonical" href="https?:\/\//.test(html) && "canonical",
        !meta(html, "property", "og:image") && "og:image",
        ...["zh-CN", "en", "x-default"].map(
          (lang) =>
            !html.includes(`<link rel="alternate" hreflang="${lang}"`) && `hreflang ${lang}`,
        ),
      ].filter(Boolean);
      if (missing.length > 0) problems.push(`${file}: ${missing.join(", ")}`);
    }
    expect(problems).toEqual([]);
  });

  test("locked posts leak no text", async () => {
    const { posts } = await loadContent(ROOT);
    const locked = posts.filter((post) => post.encryption);
    expect(locked.length).toBeGreaterThan(0);
    const outputs: [string, string][] = [];
    for (const file of [...(await files("**/*.html")), "rss.xml", "sitemap-0.xml"]) {
      outputs.push([file, await text(file)]);
    }
    for (const file of await files("pagefind/fragment/*.pf_fragment")) {
      const bytes = new Uint8Array(await Bun.file(path.join(DIST, file)).arrayBuffer());
      outputs.push([file, new TextDecoder().decode(Bun.gunzipSync(bytes))]);
    }
    const leaks: string[] = [];
    for (const post of locked) {
      // The summary is part of what the password protects too.
      const lines = [plainText(post.doc), post.summary]
        .join("\n")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length >= 6);
      for (const line of lines) {
        for (const [file, body] of outputs) {
          if (body.includes(line)) leaks.push(`${post.slug}: "${line}" in ${file}`);
        }
      }
      const page = await text(`posts/${post.slug}/index.html`);
      expect(page).toContain("data-locked");
      expect(page).toContain('<meta name="robots" content="noindex"');
      expect(page).not.toContain("data-pagefind-body");
    }
    expect(leaks).toEqual([]);
  });

  test("post references link to built pages, and locked posts are never backlinks", async () => {
    const { posts } = await loadContent(ROOT);
    const lockedPaths = posts
      .filter((post) => post.encryption)
      .flatMap((post) => [`/posts/${post.slug}`, `/en/posts/${post.slug}`]);
    const broken: string[] = [];
    const leaked: string[] = [];
    let references = 0;
    for (const file of await files("**/*.html")) {
      const html = await text(file);
      for (const match of html.matchAll(/<a class="post-ref" href="([^"]+)"/g)) {
        references++;
        const target = path.join(DIST, match[1] ?? "", "index.html");
        if (!(await Bun.file(target).exists())) broken.push(`${file}: ${match[1]}`);
      }
      for (const section of html.matchAll(
        /<section[^>]*data-backlinks[^>]*>([\s\S]*?)<\/section>/g,
      )) {
        for (const href of lockedPaths) {
          if ((section[1] ?? "").includes(`href="${href}"`)) leaked.push(`${file}: ${href}`);
        }
      }
    }
    expect(references).toBeGreaterThan(0);
    expect(broken).toEqual([]);
    expect(leaked).toEqual([]);
  });

  test("the notes timeline is paged: no page over the limit, every note once", async () => {
    const { notes } = await loadContent(ROOT);
    for (const prefix of ["", "en/"]) {
      const pages = [
        `${prefix}notes/index.html`,
        ...(await files(`${prefix}notes/page/*/index.html`)),
      ];
      const ids: string[] = [];
      for (const file of pages) {
        const onPage = [...(await text(file)).matchAll(/<article id="note-([a-z0-9]+)"/g)];
        expect(onPage.length).toBeLessThanOrEqual(NOTES_PER_PAGE);
        ids.push(...onPage.map((match) => match[1] ?? ""));
      }
      expect(ids.sort()).toEqual(notes.map((note) => note.id).sort());
    }
  });

  test("pages stay within the JavaScript budget", async () => {
    const over: string[] = [];
    for (const file of await files("**/*.html")) {
      const html = await text(file);
      let size = 0;
      for (const match of html.matchAll(/<script\b[^>]*\bsrc="(\/_astro\/[^"]+\.js)"/g)) {
        size += Bun.gzipSync(await Bun.file(path.join(DIST, match[1] ?? "")).arrayBuffer()).length;
      }
      for (const match of html.matchAll(
        /<script\b(?![^>]*\b(?:src|type="application\/(?:ld\+)?json")\b)[^>]*>([\s\S]*?)<\/script>/g,
      )) {
        size += Bun.gzipSync(match[1] ?? "").length;
      }
      if (size > JS_BUDGET) over.push(`${file}: ${(size / 1024).toFixed(1)} KB`);
    }
    expect(over).toEqual([]);
  });

  test("the sitemap lists pages only", async () => {
    const sitemap = await text("sitemap-0.xml");
    expect(sitemap).toContain("<loc>");
    expect(sitemap).not.toMatch(/\/(404|og|giscus)\b/);
    expect(sitemap).toContain('hreflang="en"');
  });
});
