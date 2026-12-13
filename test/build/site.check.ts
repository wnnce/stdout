/**
 * Checks on the built site (`apps/site/dist`), run by `bun run test:dist` after `bun run build`
 * of the example content: SEO tags on every page, locked posts kept out of indexes and search,
 * post references, redirects from old slugs, series, categories, private posts kept out of
 * everything, notes paging, and a JS budget per page. They guard this code, so they run
 * here only, never on an instance's build.
 */
import { describe, expect, test } from "bun:test";
import path from "node:path";
import { dayKey, isPrivateCategory } from "@blog/content";
import { loadContent, publicContent } from "@blog/content/load";
import { LOCALES, translator } from "../../apps/site/src/i18n/messages";
import { NOTES_PER_PAGE } from "../../apps/site/src/lib/paging";
import { ROOT } from "../source";

const DIST = path.join(ROOT, "apps/site/dist");
const EXAMPLES = path.join(ROOT, "examples");
/** Page JavaScript budget in bytes after gzip, excluding the on-demand Pagefind bundle. */
const JS_BUDGET = 30 * 1024;

async function files(pattern: string): Promise<string[]> {
  const out: string[] = [];
  for await (const file of new Bun.Glob(pattern).scan({ cwd: DIST })) out.push(file);
  return out.sort();
}

const text = (file: string) => Bun.file(path.join(DIST, file)).text();

/** What the site shows of the examples: private posts left out. */
const examples = async () => publicContent(await loadContent(EXAMPLES));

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

  test("a post's TOC is in the HTML before its article, and the mobile bar starts on its label", async () => {
    const html = await text("posts/hello-world/index.html");
    // The TOC paints before a long article finishes parsing.
    expect(html.indexOf("data-toc-slot")).toBeLessThan(html.indexOf('<article id="article"'));
    // The script shows the label until a heading is reached; the build must match, or it flickers.
    expect(html).toMatch(/data-mobile-toc-current[^>]*>\s*目录\s*</);
    // The ambient wave background is omitted on article reading pages and present on index pages.
    expect(html).not.toContain("data-wave-bg");
    expect(await text("index.html")).toContain("data-wave-bg");
  });

  test("locked posts are locked, not indexed and not searchable", async () => {
    const { posts } = await examples();
    const locked = posts.filter((post) => post.encryption);
    expect(locked.length).toBeGreaterThan(0);
    for (const post of locked) {
      const page = await text(`posts/${post.slug}/index.html`);
      expect(page).toContain("data-locked");
      expect(page).toContain('<meta name="robots" content="noindex"');
      expect(page).not.toContain("data-pagefind-body");
    }
  });

  test("post references link to built pages, and locked posts are never backlinks", async () => {
    const { posts } = await examples();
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

  test("old slugs redirect to built pages, and feed items are keyed by post id", async () => {
    const { posts } = await examples();
    const rules = (await text("_redirects")).trim().split("\n").filter(Boolean);
    expect(rules.length).toBe(posts.reduce((n, post) => n + post.aliases.length * 2, 0));
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      const [from = "", to = "", status] = rule.split(" ");
      expect(status).toBe("301");
      expect(await Bun.file(path.join(DIST, to, "index.html")).exists()).toBe(true);
      expect(await Bun.file(path.join(DIST, from, "index.html")).exists()).toBe(false);
    }
    const guids = [
      ...(await text("rss.xml")).matchAll(/<guid isPermaLink="false">([^<]+)<\/guid>/g),
    ];
    expect(guids.map((m) => m[1])).toEqual(posts.slice(0, guids.length).map((post) => post.id));
  });

  test("a post in a series shows the series, which has a page in each locale", async () => {
    const { posts, series } = await examples();
    const members = posts.filter((post) => post.series);
    expect(members.length).toBeGreaterThan(0);
    for (const post of members) {
      const entry = series.find((s) => s.id === post.series);
      for (const prefix of ["", "en/"]) {
        expect(await text(`${prefix}posts/${post.slug}/index.html`)).toContain("data-series-box");
        expect(await text(`${prefix}series/${entry?.slug}/index.html`)).toContain(post.title);
      }
    }
  });

  test("private posts and categories appear nowhere in the build", async () => {
    const all = await loadContent(EXAMPLES);
    const hidden = all.posts.filter((post) => isPrivateCategory(all.categories, post.category));
    const hiddenCategories = all.categories.filter((c) => isPrivateCategory(all.categories, c.id));
    expect(hidden.length).toBeGreaterThan(0);
    const needles = [
      ...hidden.flatMap((post) => [post.id, `/posts/${post.slug}`, post.title]),
      // Names can be ordinary words ("2026"); slugs are what pages are built under.
      ...hiddenCategories.map((c) => `/categories/${c.slug}"`),
    ];
    const leaks: string[] = [];
    for (const file of await files("**/*.{html,xml,txt,json}")) {
      const body = await text(file);
      for (const needle of needles) if (body.includes(needle)) leaks.push(`${file}: ${needle}`);
    }
    expect(leaks).toEqual([]);
    for (const post of hidden) {
      expect(await Bun.file(path.join(DIST, `posts/${post.slug}/index.html`)).exists()).toBe(false);
      expect(await Bun.file(path.join(DIST, `og/${post.id}.png`)).exists()).toBe(false);
    }
  });

  test("each category with posts has a page listing them, its subcategories' included", async () => {
    const { posts } = await examples();
    const categorized = posts.filter((post) => post.category);
    expect(categorized.length).toBeGreaterThan(0);
    const index = await text("categories/index.html");
    for (const post of categorized) {
      const html = await text(`posts/${post.slug}/index.html`);
      const match = /href="\/categories\/([^"]+)"/.exec(html);
      expect(match).not.toBeNull();
      expect(index).toContain(`/categories/${match?.[1]}`);
      expect(await text(`categories/${match?.[1]}/index.html`)).toContain(post.title);
    }
  });

  test("the notes timeline is paged: no page over the limit, every note once", async () => {
    const { notes } = await examples();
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

  test("home and notes show only their own creations and edits in both locales", async () => {
    const { site, posts, notes } = await examples();
    const dates = {
      post: posts.map((post) => dayKey(post.publishedAt, site.timezone)),
      note: notes.map((note) => dayKey(note.createdAt, site.timezone)),
    };
    const activity = [
      { date: "2026-11-15", kind: "note", created: 1, edited: 0, level: 1 },
      { date: "2026-11-20", kind: "post", created: 1, edited: 0, level: 1 },
      { date: "2026-12-07", kind: "post", created: 0, edited: 1, level: 1 },
      { date: "2026-12-08", kind: "note", created: 0, edited: 2, level: 2 },
    ];

    for (const locale of LOCALES) {
      const prefix = locale === "en" ? "en/" : "";
      const t = translator(locale);
      for (const kind of ["post", "note"] as const) {
        const file = kind === "post" ? "index.html" : "notes/index.html";
        const html = await text(prefix + file);
        const figure = /<figure[^>]*class="heatmap"[^>]*>[\s\S]*?<\/figure>/.exec(html)?.[0] ?? "";
        expect(figure).toContain(`aria-label="${t(`heatmap.${kind}.label`)}"`);
        const cells = [...figure.matchAll(/<span[^>]* data-date="([\d-]+)"[^>]*>/g)];
        expect(cells.length).toBeGreaterThanOrEqual(365);
        const first = cells[0]?.[1] ?? "";
        const last = cells.at(-1)?.[1] ?? "";
        const inWindow = (date: string) => date >= first && date <= last;

        // The examples eventually fall outside the build's rolling window.
        const visible = activity.filter((item) => inWindow(item.date));
        for (const item of visible) {
          const cell = cells.find((match) => match[1] === item.date)?.[0] ?? "";
          const created = kind === item.kind ? item.created : 0;
          const edited = kind === item.kind ? item.edited : 0;
          expect(cell).toContain(
            `title="${t(`heatmap.${kind}.day`, { date: item.date, created, edited })}"`,
          );
          expect(cell).toContain(`data-level="${kind === item.kind ? item.level : 0}"`);
        }
        const created = dates[kind].filter(inWindow).length;
        const edited = visible
          .filter((item) => item.kind === kind)
          .reduce((total, item) => total + item.edited, 0);
        expect(figure).toContain(t(`heatmap.${kind}.total`, { created, edited }));
      }

      const calendar = await text(prefix + "notes/2026-12/index.html");
      expect(calendar).toContain('href="#day-2026-12-01"');
      expect(calendar).toContain('id="day-2026-12-01"');
      expect(calendar).not.toContain('day-2026-12-08"');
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
