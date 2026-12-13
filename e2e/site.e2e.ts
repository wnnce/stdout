/**
 * The built reading site in a headless browser: theme switching, search over the Pagefind
 * index (Chinese included), unlocking a locked post, and the English pages. Builds the site
 * first with a known password for the demo encryption group.
 *
 *   bun run e2e
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import path from "node:path";
import { type Page, openPage } from "./cdp";
import { dayKey, monthKey } from "@blog/content";
import { loadContent } from "@blog/content/load";
import { ROOT, serveStatic, startObscura } from "./harness";

const PASSWORD = "e2e-correct-horse-battery";
const SITE = path.join(ROOT, "apps/site");

let page: Page;
let site: { url: string; stop(): void };
let browser: { port: number; stop(): void };

beforeAll(async () => {
  const build = Bun.spawnSync(["bun", "run", "build"], {
    cwd: SITE,
    // `bun test` sets NODE_ENV=test, which would make Astro build in development mode.
    env: {
      ...process.env,
      NODE_ENV: "production",
      ENCRYPTION_GROUPS: JSON.stringify({ friends: [PASSWORD] }),
      // The example content, at the address the deploy action would pass.
      CONTENT_ROOT: "examples",
      SITE_URL: "https://blog.example.com",
    },
    stdout: "ignore",
    stderr: "pipe",
  });
  if (build.exitCode !== 0) throw new Error(build.stderr.toString());
  site = serveStatic(path.join(SITE, "dist"));
  browser = await startObscura();
  page = await openPage(browser.port);
}, 180_000);

afterAll(() => {
  page?.close();
  browser?.stop();
  site?.stop();
});

const typeInto = (selector: string, value: string) =>
  page.evaluate(`(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    input.value = ${JSON.stringify(value)};
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);

describe("reading site", () => {
  test("theme: follows the system, cycles auto → light → dark, and is remembered", async () => {
    await page.navigate(`${site.url}/`);
    expect(await page.evaluate("document.documentElement.lang")).toBe("zh-CN");
    const system = await page.evaluate<boolean>(
      "matchMedia('(prefers-color-scheme: dark)').matches",
    );
    expect(await page.evaluate("document.documentElement.dataset.themeChoice")).toBe("auto");
    expect(await page.evaluate("document.documentElement.dataset.theme")).toBe(
      system ? "one-dark-pro" : "github-light",
    );
    // Header and drawer each have a toggle; both drive the same state.
    expect(await page.evaluate("document.querySelectorAll('[data-theme-toggle]').length")).toBe(2);
    const click = () => page.evaluate("document.querySelector('[data-theme-toggle]').click()");
    await click();
    expect(await page.evaluate("document.documentElement.dataset.theme")).toBe("github-light");
    await click();
    expect(await page.evaluate("document.documentElement.dataset.theme")).toBe("one-dark-pro");
    expect(await page.evaluate("document.documentElement.classList.contains('dark')")).toBe(true);
    expect(await page.evaluate("localStorage.getItem('blog-theme')")).toBe("dark");
    await page.navigate(`${site.url}/tags`);
    expect(await page.evaluate("document.documentElement.dataset.theme")).toBe("one-dark-pro");
    expect(await page.evaluate("document.documentElement.dataset.themeChoice")).toBe("dark");
    expect(
      await page.evaluate(
        "getComputedStyle(document.documentElement).getPropertyValue('--tk-canvas').trim()",
      ),
    ).toBe("#282c34");
    await page.evaluate("document.querySelector('[data-theme-toggle]').click()");
    expect(await page.evaluate("localStorage.getItem('blog-theme')")).toBeNull();
  });

  test("mobile menu: toggles with navigation, theme and language, closes on outside click", async () => {
    await page.navigate(`${site.url}/posts/hello-world`);
    expect(
      await page.evaluate("document.querySelector('[data-menu-panel]').hasAttribute('data-open')"),
    ).toBe(false);
    await page.evaluate("document.querySelector('[data-menu-toggle]').click()");
    expect(
      await page.evaluate("document.querySelector('[data-menu-panel]').hasAttribute('data-open')"),
    ).toBe(true);
    const links = await page.evaluate<string[]>(
      "[...document.querySelectorAll('[data-menu-panel] nav a')].map((a) => a.getAttribute('href'))",
    );
    expect(links).toEqual(["/", "/notes", "/tags", "/categories", "/series", "/links", "/about"]);
    expect(
      await page.evaluate(
        "document.querySelector('[data-menu-panel] a[hreflang=\"en\"]').getAttribute('href')",
      ),
    ).toBe("/en/posts/hello-world");
    expect(
      await page.evaluate("!!document.querySelector('[data-menu-panel] [data-theme-toggle]')"),
    ).toBe(true);
    await page.evaluate(
      "document.querySelector('main').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))",
    );
    expect(
      await page.evaluate("document.querySelector('[data-menu-panel]').hasAttribute('data-open')"),
    ).toBe(false);
  });

  test("home lists posts, the heatmap and the notice", async () => {
    await page.navigate(`${site.url}/`);
    const titles = await page.evaluate<string[]>(
      "[...document.querySelectorAll('main a[href^=\"/posts/\"]')].map((a) => a.textContent.trim())",
    );
    expect(titles.some((t) => t.includes("你好，世界"))).toBe(true);
    expect(titles.some((t) => t.includes("只给朋友看的一篇"))).toBe(true);
    // Each row: the summary when there is one (never for a locked post), and linked tags.
    const rows = await page.evaluate<
      { title: string; summary: string | null; tags: string[] }[]
    >(`[...document.querySelectorAll('[data-post-row]')].map((row) => ({
      title: row.querySelector('a[href^="/posts/"]').textContent.trim(),
      summary: row.querySelector('[data-post-summary]')?.textContent.trim() ?? null,
      tags: [...row.querySelectorAll('[data-post-tags] a')].map((a) => a.getAttribute('href')),
    }))`);
    const hello = rows.find((row) => row.title.includes("你好，世界"));
    expect(hello?.summary).toBeTruthy();
    expect(hello?.tags).toContain("/tags/博客");
    const locked = rows.find((row) => row.title.includes("只给朋友看的一篇"));
    expect(locked?.summary).toBeNull();
    expect(locked?.tags.length).toBeGreaterThan(0);
    expect(await page.evaluate("!!document.querySelector('[data-heatmap-scroll]')")).toBe(true);
    expect(
      await page.evaluate("document.querySelectorAll('.heatmap-day[title]').length"),
    ).toBeGreaterThan(300);
    expect(await page.evaluate("document.querySelector('[data-notice]')?.hidden")).toBe(false);
  });

  test("post page: rendered blocks, enhancements and table of contents", async () => {
    await page.navigate(`${site.url}/posts/hello-world`);
    expect(
      await page.evaluate(
        "document.querySelectorAll('.content figure.mermaid .zoomable > svg').length",
      ),
    ).toBe(2);
    expect(
      await page.evaluate("document.querySelectorAll('.code-copy[aria-label=\"复制\"]').length"),
    ).toBe(2);
    expect(await page.evaluate("document.querySelectorAll('.content .zoom-open').length")).toBe(2);
    expect(await page.evaluate("document.querySelectorAll('[data-toc] a').length")).toBeGreaterThan(
      5,
    );
    expect(await page.evaluate("document.querySelector('[data-mobile-toc]').hidden")).toBe(false);
    await page.evaluate("document.querySelector('[data-toc-toggle]').click()");
    expect(
      await page.evaluate(
        "document.querySelector('[data-mobile-toc-panel]').hasAttribute('data-open')",
      ),
    ).toBe(true);
    expect(
      await page.evaluate("document.querySelectorAll('[data-mobile-toc-body] a').length"),
    ).toBeGreaterThan(5);
    await page.evaluate("document.querySelector('[data-toc-toggle]').click()");
    expect(
      await page.evaluate(
        "document.querySelector('[data-mobile-toc-panel]').hasAttribute('data-open')",
      ),
    ).toBe(false);
    // At the top no heading has been reached: the bar names the TOC, as the build rendered it.
    expect(
      await page.evaluate("document.querySelector('[data-mobile-toc-current]').textContent.trim()"),
    ).toBe("目录");
    // One header panel at a time: opening the menu closes the TOC panel.
    await page.evaluate("document.querySelector('[data-toc-toggle]').click()");
    await page.evaluate("document.querySelector('[data-menu-toggle]').click()");
    expect(
      await page.evaluate(
        "[document.querySelector('[data-mobile-toc-panel]').hasAttribute('data-open'), document.querySelector('[data-menu-panel]').hasAttribute('data-open')]",
      ),
    ).toEqual([false, true]);
    await page.evaluate("document.querySelector('[data-menu-toggle]').click()");
    // The skip link jumps past the header and the TOC (which precedes the article) to the post.
    expect(
      await page.evaluate(
        "document.querySelector(document.querySelector('.skip-link').getAttribute('href')).tagName",
      ),
    ).toBe("ARTICLE");
    expect(await page.evaluate("!!document.querySelector('[data-back-to-top]')")).toBe(true);
    expect(await page.evaluate("!!document.querySelector('.katex')")).toBe(true);
    expect(
      await page.evaluate(
        "document.querySelector('script[type=\"application/ld+json\"]').textContent",
      ),
    ).toContain("BlogPosting");
  });

  test("post page: its series, the stale notice hidden while fresh, the share panel", async () => {
    await page.navigate(`${site.url}/posts/hello-world`);
    expect(
      await page.evaluate(
        "document.querySelector('[data-series-box] [aria-current=page]').textContent.trim()",
      ),
    ).toBe(await page.evaluate("document.querySelector('h1').textContent.replace('#', '').trim()"));
    // Updated days ago: the notice stays hidden (`isStale` has its own unit test).
    expect(await page.evaluate("document.querySelector('[data-stale-notice]').hidden")).toBe(true);

    expect(await page.evaluate("document.querySelector('[data-share-panel]').hidden")).toBe(true);
    await page.evaluate("document.querySelector('[data-share-toggle]').click()");
    expect(
      await page.evaluate(
        "[document.querySelector('[data-share-panel]').hidden, document.querySelector('[data-share-toggle]').getAttribute('aria-expanded')]",
      ),
    ).toEqual([false, "true"]);
    expect(
      await page.evaluate(
        "document.querySelector('[data-share-panel] a[href^=\"https://x.com/\"]').href",
      ),
    ).toContain(encodeURIComponent("https://blog.example.com/posts/hello-world"));
    await page.evaluate("document.querySelector('[data-share-wechat]').click()");
    expect(
      await page.evaluate(
        "!document.querySelector('[data-share-qr]').hidden && !!document.querySelector('[data-share-qr] svg')",
      ),
    ).toBe(true);
  });

  test("search finds Chinese words inside sentences, not locked posts", async () => {
    await page.navigate(`${site.url}/`);
    await page.evaluate("document.querySelector('[data-search-open]').click()");
    await page.waitFor("document.querySelector('[data-search]').open");
    await typeInto("[data-search-input]", "渲染器");
    const found = await page.waitFor<string[]>(
      "(() => { const r = [...document.querySelectorAll('[data-search-results] a')].map((a) => a.getAttribute('href')); return r.length ? r : null; })()",
    );
    expect(found).toContain("/posts/hello-world");
    // The matched words are highlighted, not shown as escaped markup.
    const excerpt = await page.evaluate<{ marks: number; text: string }>(
      "(() => { const r = document.querySelector('[data-search-results]'); return { marks: r.querySelectorAll('mark').length, text: r.textContent }; })()",
    );
    expect(excerpt.marks).toBeGreaterThan(0);
    expect(excerpt.text).not.toContain("<mark>");
    await typeInto("[data-search-input]", "回归样例");
    await page.waitFor(
      "[...document.querySelectorAll('[data-search-results] a')].some((a) => a.getAttribute('href') === '/posts/hello-world')",
    );
    // Words of the locked post may match other pages, but never the locked post itself.
    await typeInto("[data-search-input]", "秘密的小标题");
    await page.waitFor(
      "!document.querySelector('[data-search-status]').hidden || document.querySelectorAll('[data-search-results] a').length > 0",
    );
    await Bun.sleep(500);
    expect(
      await page.evaluate(
        "[...document.querySelectorAll('[data-search-results] a')].map((a) => a.getAttribute('href'))",
      ),
    ).not.toContain("/posts/private-notes");
  });

  test("locked post: wrong password fails, right one unlocks and is remembered", async () => {
    await page.navigate(`${site.url}/posts/private-notes`);
    expect(await page.evaluate("document.body.innerHTML.includes('秘密的小标题')")).toBe(false);
    await page.evaluate(`(() => {
      const form = document.querySelector("[data-unlock-form]");
      form.querySelector("input").value = "wrong-password";
      form.requestSubmit();
    })()`);
    await page.waitFor("!document.querySelector('[data-unlock-error]').hidden", 30_000);
    await page.evaluate(`(() => {
      const form = document.querySelector("[data-unlock-form]");
      form.querySelector("input").value = ${JSON.stringify(PASSWORD)};
      form.requestSubmit();
    })()`);
    await page.waitFor(
      "document.querySelector('[data-locked-content] h2')?.textContent === '秘密的小标题'",
      30_000,
    );
    expect(await page.evaluate("document.querySelector('[data-word-count]').textContent")).toMatch(
      /\d+ 字/,
    );
    expect(await page.evaluate("!!localStorage.getItem('blog-key:friends')")).toBe(true);
    expect(
      await page.evaluate(
        "document.querySelectorAll('[data-locked-content] .code-copy[data-ready]').length",
      ),
    ).toBe(1);

    await page.navigate(`${site.url}/posts/private-notes`);
    await page.waitFor(
      "document.querySelector('[data-locked-content] h2')?.textContent === '秘密的小标题'",
    );
    expect(await page.evaluate("!!document.querySelector('[data-unlock-form]')")).toBe(false);
  });

  test("English pages", async () => {
    await page.navigate(`${site.url}/en/posts/why-static`);
    expect(await page.evaluate("document.documentElement.lang")).toBe("en");
    expect(
      await page.evaluate(
        "document.querySelector('header nav[aria-label=\"Navigation\"]').textContent",
      ),
    ).toContain("Notes");
    expect(
      await page.evaluate("document.querySelector('[data-locale-switch]').getAttribute('href')"),
    ).toBe("/posts/why-static");
    expect(await page.evaluate("document.querySelector('link[hreflang=\"zh-CN\"]').href")).toBe(
      "https://blog.example.com/posts/why-static",
    );
  });

  test("notes timeline (paged) and calendar match content/", async () => {
    const { site: config, notes } = await loadContent(path.join(ROOT, "examples"));
    // Follow "older" from /notes to the last page: every note shows up once, in order.
    const seen: string[] = [];
    let next: string | null = `${site.url}/notes`;
    while (next) {
      await page.navigate(next);
      seen.push(
        ...(await page.evaluate<string[]>(
          "[...document.querySelectorAll('article[id^=\"note-\"]')].map((a) => a.id.slice(5))",
        )),
      );
      next = await page.evaluate<string | null>(
        "document.querySelector('[data-notes-pager] a[rel=next]')?.href ?? null",
      );
    }
    expect(seen).toEqual(notes.map((note) => note.id));
    // The month of the newest note, and its busiest day.
    const newest = notes[0];
    if (!newest) return;
    const month = monthKey(newest.createdAt, config.timezone);
    const perDay = new Map<string, number>();
    for (const note of notes) {
      const day = dayKey(note.createdAt, config.timezone);
      if (day.startsWith(month)) perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }
    const [day, count] = [...perDay].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
    await page.navigate(`${site.url}/notes/${month}`);
    const days = Number(month.slice(5)) === 2 ? [28, 29] : [30, 31];
    expect(days).toContain(
      await page.evaluate<number>("document.querySelectorAll('td[data-in-month]').length"),
    );
    expect(
      await page.evaluate(`document.querySelector('a[href="#day-${day}"]').textContent.trim()`),
    ).toBe(`${count} 条`);
  });

  test("unknown paths get the 404 page", async () => {
    await page.navigate(`${site.url}/nope`);
    expect(await page.evaluate("document.title")).toContain("页面不存在");
  });

  test("no script errors", () => {
    expect(page.errors).toEqual([]);
  });
});
