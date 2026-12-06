/**
 * The studio in a headless browser against a temporary git repository and a fake S3 bucket:
 * write and publish a post, a note and site settings, upload an image, then build the site
 * from that repository and find the new post on it. obscura has no contentEditable, so the
 * Tiptap editor is driven through its API (`.ProseMirror.editor`) and React inputs through
 * their props.
 *
 *   bun run e2e
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { type Page, openPage } from "./cdp";
import { loadContent } from "@blog/content/load";
import {
  fakeGitHubOAuth,
  fakeS3,
  ROOT,
  startObscura,
  tempContentRepo,
  waitForHttp,
} from "./harness";

const STUDIO = path.join(ROOT, "apps/studio");
let repo = "";
let studioUrl = "";
let page: Page;
let s3: ReturnType<typeof fakeS3>;
let github: ReturnType<typeof fakeGitHubOAuth>;
let studio: ReturnType<typeof Bun.spawn>;
let browser: { port: number; stop(): void };

beforeAll(async () => {
  const build = Bun.spawnSync(["bunx", "vite", "build"], {
    cwd: STUDIO,
    stdout: "ignore",
    stderr: "pipe",
  });
  if (build.exitCode !== 0) throw new Error(build.stderr.toString());
  repo = await tempContentRepo();
  s3 = fakeS3();
  github = fakeGitHubOAuth();
  const port = 4400 + Math.floor(Math.random() * 400);
  studioUrl = `http://127.0.0.1:${port}`;
  studio = Bun.spawn(["bun", "src/server/main.ts"], {
    cwd: STUDIO,
    env: {
      ...process.env,
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      PORT: String(port),
      CONTENT_STORE: "local",
      LOCAL_ROOT: repo,
      LOCAL_GIT_COMMIT: "1",
      DATABASE_PATH: path.join(repo, ".studio.db"),
      S3_ENDPOINT: s3.url,
      S3_BUCKET: "blog",
      S3_REGION: "us-east-1",
      S3_ACCESS_KEY_ID: "AKIDE2E",
      S3_SECRET_ACCESS_KEY: "secret",
      MEDIA_BASE_URL: `${s3.url}/blog`,
      STUDIO_AUTH: "github",
      STUDIO_PUBLIC_URL: studioUrl,
      STUDIO_GITHUB_USER_ID: String(github.account.id),
      GITHUB_OAUTH_CLIENT_ID: "client",
      GITHUB_OAUTH_CLIENT_SECRET: "secret",
      GITHUB_URL: github.url,
      GITHUB_API_URL: github.url,
    },
    stdout: "ignore",
    stderr: "inherit",
  });
  await waitForHttp(`${studioUrl}/api/auth/session`);
  browser = await startObscura();
  page = await openPage(browser.port);
}, 180_000);

afterAll(async () => {
  page?.close();
  browser?.stop();
  studio?.kill();
  s3?.stop();
  github?.stop();
  if (repo) await rm(repo, { recursive: true, force: true });
});

const readRepo = (file: string) => Bun.file(path.join(repo, file));
const gitLog = () =>
  Bun.spawnSync(["git", "log", "--format=%s"], { cwd: repo }).stdout.toString().trim().split("\n");

/** Sets a React-controlled input or textarea by calling its onChange prop. */
const setReactValue = (selector: string, value: string) =>
  page.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    const key = Object.keys(el).find((k) => k.startsWith("__reactProps"));
    el[key].onChange({ target: { value: ${JSON.stringify(value)}, checked: false }, currentTarget: el });
  })()`);

const clickButton = (text: string) =>
  page.evaluate(`(() => {
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)});
    if (!button) throw new Error("no button " + ${JSON.stringify(text)});
    button.click();
  })()`);

describe("studio", () => {
  test("asks for login, logs in with GitHub, and lands on the page it was going to", async () => {
    await page.navigate(`${studioUrl}/notes`);
    await page.waitFor("location.pathname === '/login'");
    expect(await page.evaluate<string>("location.search")).toBe("?next=%2Fnotes");
    await page.evaluate(
      "[...document.querySelectorAll('a')].find((a) => a.textContent.includes('用 GitHub 登录')).click()",
    );
    await page.waitFor(
      "location.pathname === '/notes' && !!document.querySelector('.ProseMirror')",
    );
    const session = await page.evaluate<{ user: { login: string } | null }>(
      "fetch('/api/auth/session').then((r) => r.json())",
    );
    expect(session.user?.login).toBe("author");
  });

  test("lists the posts in the repository", async () => {
    await page.navigate(`${studioUrl}/`);
    await page.waitFor(
      'document.querySelectorAll(\'main a[href^="/posts/"], a[href^="/posts/"]\').length >= 3',
    );
    const text = await page.evaluate<string>("document.body.textContent");
    expect(text).toContain("你好，世界");
    expect(text).toContain("已发布");
  });

  test("pages notes and filters posts", async () => {
    const { notes, posts } = await loadContent(repo);
    await page.navigate(`${studioUrl}/notes`);
    const countNotes = "document.querySelectorAll('ol > li').length";
    await page.waitFor(`${countNotes} > 0`);
    expect(await page.evaluate(countNotes)).toBe(Math.min(30, notes.length));
    if (notes.length > 30) {
      await clickButton("加载更多");
      await page.waitFor(`${countNotes} > 30`);
      expect(await page.evaluate(countNotes)).toBe(Math.min(60, notes.length));
    }

    await page.navigate(`${studioUrl}/`);
    const rows = "document.querySelectorAll('a[href^=\"/posts/\"]').length";
    await page.waitFor(`${rows} > 0`);
    expect(await page.evaluate("document.body.textContent")).toContain(`共 ${posts.length} 篇`);
    const target = posts.find((post) => !post.encryption) ?? posts[0];
    await setReactValue("input[aria-label='搜索文章']", target?.title ?? "");
    await page.waitFor(`${rows} === 1`);
    expect(
      await page.evaluate("document.querySelector('a[href^=\"/posts/\"]').textContent"),
    ).toContain(target?.title ?? "");
    await setReactValue("input[aria-label='搜索文章']", "");
    await page.waitFor(`${rows} === ${Math.min(30, posts.length)}`);
    await clickButton("草稿");
    await page.waitFor("document.body.textContent.includes('没有符合条件的文章')");
    await clickButton("全部");
    await page.waitFor(`${rows} > 0`);
  });

  test("writes a post, autosaves it and publishes it as a commit", async () => {
    await clickButton("写文章");
    const id = await page.waitFor<string>(
      "location.pathname.match(/^\\/posts\\/([a-z0-9]+)$/)?.[1]",
    );
    await page.waitFor("document.querySelector('.ProseMirror')?.editor");
    await setReactValue("textarea[aria-label='标题']", "从 Studio 发布的文章");
    await page.evaluate(`document.querySelector('.ProseMirror').editor.commands.setContent({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "小标题" }] },
        { type: "paragraph", content: [{ type: "text", text: "这是在 studio 里写的正文。" }] },
        { type: "callout", attrs: { color: "green", emoji: "✅" }, content: [{ type: "paragraph", content: [{ type: "text", text: "高亮块" }] }] }
      ]
    }, { emitUpdate: true })`);
    // "[[" searches published posts; picking one inserts a reference showing its title.
    await page.evaluate(
      "document.querySelector('.ProseMirror').editor.chain().focus('end').insertContent('参见 [[static').run()",
    );
    await page.waitFor(
      "[...document.querySelectorAll('[role=option]')].some((o) => o.textContent.includes('Why I moved my blog'))",
    );
    await page.evaluate(
      "[...document.querySelectorAll('[role=option]')].find((o) => o.textContent.includes('Why I moved my blog')).click()",
    );
    await page.waitFor(
      "document.querySelector('.ProseMirror [data-post-ref=term2026en1]')?.textContent === 'Why I moved my blog to a static site'",
    );
    await page.waitFor("document.body.textContent.includes('已保存')");
    // Settings live in the draft too.
    await page.evaluate("document.querySelector('button[aria-label=\"文章设置\"]').click()");
    await page.waitFor("!!document.querySelector('aside input')");
    await setReactValue("aside input", "from-studio");
    await page.waitFor("document.body.textContent.includes('已保存')");
    await page.waitFor(
      "!document.querySelector('header button.bg-accent')?.disabled || [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '发布' && !b.disabled)",
    );
    await clickButton("发布");
    await page.waitFor(
      "[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '确认发布')",
    );
    await setReactValue("input[aria-label='发布说明']", "first post from studio");
    await clickButton("确认发布");
    await page.waitFor("document.body.textContent.includes('已发布，网站会在构建完成后更新')");

    const published = await readRepo(`content/posts/${id}.json`).json();
    expect(published).toMatchObject({ id, slug: "from-studio", title: "从 Studio 发布的文章" });
    expect(published.doc.content[2]).toMatchObject({ type: "callout", attrs: { color: "green" } });
    expect(JSON.stringify(published.doc)).toContain(
      '{"type":"postRef","attrs":{"id":"term2026en1"}}',
    );
    expect(gitLog()[0]).toBe("content: first post from studio");
  });

  test("publishes a note", async () => {
    await page.navigate(`${studioUrl}/notes`);
    await page.waitFor("document.querySelector('.ProseMirror')?.editor");
    await page.evaluate(`document.querySelector('.ProseMirror').editor.commands.setContent({
      type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "e2e 随记" }] }]
    }, { emitUpdate: true })`);
    await setReactValue("input[aria-label='标签']", "测试");
    await page.waitFor(
      "[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '发布' && !b.disabled)",
    );
    await clickButton("发布");
    await page.waitFor(
      "[...document.querySelectorAll('li')].some((li) => li.textContent.includes('e2e 随记'))",
    );
    expect(gitLog()[0]).toBe("content: add note");
  });

  test("saves site settings", async () => {
    await page.navigate(`${studioUrl}/settings`);
    await page.waitFor("document.querySelectorAll('main input, input').length > 3");
    await setReactValue("input", "e2e blog");
    await clickButton("保存并发布");
    await page.waitFor("document.body.textContent.includes('已保存并发布')");
    expect((await readRepo("content/site.json").json()).title).toBe("e2e blog");
  });

  test("uploads images to S3 by content hash and refuses unsafe requests", async () => {
    await page.navigate(`${studioUrl}/`);
    const result = await page.evaluate<{ url: string; noHeader: number }>(`(async () => {
      const png = new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);
      const form = new FormData();
      form.set("file", new Blob([png]), "x.png");
      const ok = await fetch("/api/media", { method: "POST", headers: { "X-Studio": "1" }, body: form });
      const noHeader = await fetch("/api/posts", { method: "POST" });
      return { url: (await ok.json()).url, noHeader: noHeader.status };
    })()`);
    expect(result.url).toMatch(
      new RegExp(`^${s3.url}/blog/media/\\d{4}/\\d{2}/[0-9a-f]{32}\\.png$`),
    );
    expect(result.noHeader).toBe(403);
    expect(s3.puts[0]?.path).toMatch(/^\/blog\/media\//);
    expect(s3.puts[0]?.auth).toStartWith("AWS4-HMAC-SHA256");
  });

  test("the site built from the repository shows the new post", async () => {
    // Into the site's own dist/: Astro moves files with rename(), which fails across filesystems.
    const build = Bun.spawnSync(["bunx", "astro", "build"], {
      cwd: path.join(ROOT, "apps/site"),
      env: {
        ...process.env,
        NODE_ENV: "production",
        CONTENT_ROOT: repo,
        ENCRYPTION_GROUPS: JSON.stringify({ friends: ["e2e-password-long"] }),
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    if (build.exitCode !== 0) throw new Error(build.stdout.toString() + build.stderr.toString());
    const dist = (file: string) => Bun.file(path.join(ROOT, "apps/site/dist", file)).text();
    const html = await dist("posts/from-studio/index.html");
    expect(html).toContain("从 Studio 发布的文章");
    expect(html).toContain("这是在 studio 里写的正文。");
    expect(html).toContain(
      '<a class="post-ref" href="/posts/why-static" data-post-ref="term2026en1">',
    );
    expect(await dist("posts/why-static/index.html")).toMatch(
      /data-backlinks[\s\S]*href="\/posts\/from-studio"/,
    );
    expect(await dist("index.html")).toContain("e2e blog");
    expect(await dist("notes/index.html")).toContain("e2e 随记");
  }, 180_000);

  test("refuses another GitHub account after logging out", async () => {
    await page.navigate(`${studioUrl}/`);
    await page.waitFor("document.body.textContent.includes('退出登录')");
    await page.evaluate(
      "fetch('/api/auth/logout', { method: 'POST', headers: { 'X-Studio': '1' } })",
    );
    expect(await page.evaluate<number>("fetch('/api/posts').then((r) => r.status)")).toBe(401);
    github.account.id = 7;
    github.account.login = "someone";
    await page.navigate(`${studioUrl}/api/auth/login`);
    await page.waitFor("location.pathname === '/login' && location.search.includes('error=')");
    expect(await page.evaluate<string>("location.search")).toBe("?error=login_not_allowed");
    await page.waitFor("document.body.textContent.includes('这个 GitHub 账号不能登录')");
  });

  test("no script errors", () => {
    expect(page.errors).toEqual([]);
  });
});
