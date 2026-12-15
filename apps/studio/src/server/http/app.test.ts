import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { serveClient } from "./spa";
import { ErrorCode, ServiceUnavailableError } from "../domain/errors";
import type { MediaStorage } from "../platform/media/s3";
import { createStudio, createTestApp, doc, tempRepo } from "../testing";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

async function setup() {
  root = await tempRepo();
  const puts: string[] = [];
  const storage: MediaStorage = {
    async put(key) {
      puts.push(key);
      return `https://img.test/${key}`;
    },
  };
  const studio = createStudio(root, { storage });
  const app = createTestApp(studio);
  const call = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
    app.request(`http://studio.test${path}`, {
      ...init,
      headers: {
        host: "studio.test",
        "x-studio": "1",
        ...(typeof init.body === "string" ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
    });
  return { app, studio, call, puts };
}

const json = (value: unknown) => JSON.stringify(value);

describe("studio API", () => {
  test("an unknown API path is a JSON 404, not the client's page", async () => {
    const { app, call } = await setup();
    const client = await mkdtemp(join(tmpdir(), "studio-client-"));
    try {
      await writeFile(join(client, "index.html"), "<!doctype html>");
      serveClient(app, client);
      const missing = await call("/api/no-such-route");
      expect(missing.status).toBe(404);
      expect(await missing.json()).toMatchObject({ error: ErrorCode.NOT_FOUND });
      expect(await (await call("/posts/abc")).text()).toBe("<!doctype html>");
    } finally {
      await rm(client, { recursive: true, force: true });
    }
  });

  test("rejects unknown hosts, cross-site origins and writes without the header", async () => {
    const { app, call } = await setup();
    const evil = await app.request("http://evil.test/api/posts", {
      headers: { host: "evil.test" },
    });
    expect(evil.status).toBe(403);
    expect(await evil.json()).toMatchObject({ error: ErrorCode.FORBIDDEN });
    const crossSite = await call("/api/posts", {
      method: "POST",
      headers: { origin: "https://evil.test" },
    });
    expect(crossSite.status).toBe(403);
    expect((await call("/api/posts", { method: "POST", headers: { "x-studio": "" } })).status).toBe(
      403,
    );
    expect((await call("/api/posts")).status).toBe(200);
    const sameSite = await call("/api/posts", {
      method: "POST",
      headers: { origin: "http://studio.test" },
    });
    expect(sameSite.status).toBe(201);
  });

  test("a post's lifecycle over HTTP, with status and error codes", async () => {
    const { call } = await setup();
    const { id } = (await (await call("/api/posts", { method: "POST" })).json()) as { id: string };
    const detail = (await (await call(`/api/posts/${id}`)).json()) as {
      post: Record<string, unknown>;
      draftUpdatedAt: number;
    };
    const save = await call(`/api/posts/${id}/draft`, {
      method: "PUT",
      body: json({
        post: { ...detail.post, title: "T", slug: "t", tags: ["技术"], doc: doc("x") },
        expectedUpdatedAt: detail.draftUpdatedAt,
      }),
    });
    expect(save.status).toBe(200);

    const stale = await call(`/api/posts/${id}/draft`, {
      method: "PUT",
      body: json({ post: detail.post, expectedUpdatedAt: detail.draftUpdatedAt }),
    });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: ErrorCode.DRAFT_CONFLICT });

    const bad = await call(`/api/posts/${id}/draft`, {
      method: "PUT",
      body: json({ post: { ...detail.post, doc: { type: "nope" } }, expectedUpdatedAt: null }),
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: ErrorCode.VALIDATION_ERROR });
    // Deep inside the document too: a node without a type, or with text that is not a string.
    for (const node of [{ text: "x" }, { type: "text", text: 1 }]) {
      const deep = await call(`/api/posts/${id}/draft`, {
        method: "PUT",
        body: json({
          post: {
            ...detail.post,
            doc: { type: "doc", content: [{ type: "paragraph", content: [node] }] },
          },
          expectedUpdatedAt: null,
        }),
      });
      expect(deep.status).toBe(400);
    }

    const published = await call(`/api/posts/${id}/publish`, { method: "POST", body: "{}" });
    expect(published.status).toBe(200);
    expect(await published.json()).toMatchObject({ commit: expect.any(String) });

    const tags = await call("/api/tags");
    expect(tags.status).toBe(200);
    expect(await tags.json()).toEqual({ items: [{ name: "技术", posts: 1 }] });

    const missing = await call("/api/posts/missing00");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: ErrorCode.POST_NOT_FOUND });
    expect((await call("/api/posts/NOT-AN-ID")).status).toBe(400);
    expect((await call(`/api/posts/${id}`, { method: "DELETE" })).status).toBe(204);
  });

  test("export: a post as a Markdown file, HTML unless asked for plain", async () => {
    const { studio, call } = await setup();
    const { id } = await studio.posts.create({
      title: "Hello",
      slug: "hello",
      doc: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "u", marks: [{ type: "underline" }] }],
          },
        ],
      },
    });
    const html = await call(`/api/posts/${id}/markdown`);
    expect(html.status).toBe(200);
    expect(await html.json()).toEqual({
      filename: "hello.md",
      markdown: '---\ntitle: "Hello"\nslug: "hello"\n---\n\n<u>u</u>\n',
    });
    const plain = await call(`/api/posts/${id}/markdown?html=false`);
    expect(((await plain.json()) as { markdown: string }).markdown).toEndWith("---\n\nu\n");
    expect((await call(`/api/posts/${id}/markdown?html=no`)).status).toBe(400);
    const missing = await call("/api/posts/nopepost/markdown");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: ErrorCode.POST_NOT_FOUND });
  });

  test("preview renders with both light and dark site themes", async () => {
    const { call } = await setup();
    const response = await call("/api/preview", {
      method: "POST",
      body: json({ doc: doc("预览") }),
    });
    const data = (await response.json()) as {
      html: string;
      css: string;
      lightTheme: string;
      darkTheme: string;
    };
    expect(data.html).toBe("<p>预览</p>");
    expect(data.lightTheme).toBe("github-light");
    expect(data.darkTheme).toBe("one-dark-pro");
    expect(data.css).toContain('.site-preview[data-theme="github-light"]');
    expect(data.css).toContain('.site-preview[data-theme="one-dark-pro"]');
  });

  test("uploads: images by content hash, random names for private ones, no SVG", async () => {
    const { call, puts } = await setup();
    const upload = (bytes: Uint8Array<ArrayBuffer>, extra: Record<string, string> = {}) => {
      const form = new FormData();
      form.set("file", new File([bytes], "x"));
      for (const [k, v] of Object.entries(extra)) form.set(k, v);
      return call("/api/media", { method: "POST", body: form });
    };
    const first = await upload(PNG);
    expect(first.status).toBe(201);
    const image = (await first.json()) as { url: string };
    expect(image).toEqual({
      url: expect.stringMatching(/^https:\/\/img\.test\/media\/\d{4}\/\d{2}\/[0-9a-f]{32}\.png$/),
    });
    const again = (await (await upload(PNG)).json()) as { url: string };
    expect(again.url).toBe(image.url);
    const hidden = (await (await upload(PNG, { private: "1" })).json()) as { url: string };
    expect(hidden.url).not.toBe(image.url);
    const svg = await upload(new TextEncoder().encode("<svg onload=alert(1)>"));
    expect(svg.status).toBe(400);
    expect(puts).toHaveLength(3);
  });

  test("errors: app errors keep their status and code, anything else is a 500", async () => {
    root = await tempRepo();
    const studio = createStudio(root);
    const app = createApp({
      ...studio,
      https: false,
      hosts: ["studio.test"],
      preview: {
        render: async () => {
          throw new ServiceUnavailableError("down");
        },
      } as unknown as typeof studio.preview,
      status: {
        status: async () => {
          throw new Error("boom");
        },
      } as unknown as typeof studio.status,
    });
    const headers = { host: "studio.test", "x-studio": "1", "content-type": "application/json" };
    const unavailable = await app.request("http://studio.test/api/preview", {
      method: "POST",
      headers,
      body: json({ doc: doc("x") }),
    });
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toEqual({
      error: ErrorCode.SERVICE_UNAVAILABLE,
      message: "down",
    });
    const crashed = await app.request("http://studio.test/api/status", { headers });
    expect(crashed.status).toBe(500);
    expect(await crashed.json()).toMatchObject({ error: ErrorCode.INTERNAL_ERROR });
  });

  test("note creation and details return only the public fields", async () => {
    const { call } = await setup();
    const input = { doc: doc("A note"), tags: ["tag"] };
    const created = await call("/api/notes", { method: "POST", body: json(input) });
    expect(created.status).toBe(201);
    const response = (await created.json()) as { id: string };
    const expected = { ...input, id: expect.any(String), createdAt: expect.any(String) };
    expect(response).toEqual(expected);

    const path = `/api/notes/${response.id}`;
    expect((await call(path, { method: "PUT", body: json(input) })).status).toBe(204);
    const detail = await call(path);
    expect(detail.status).toBe(200);
    expect(await detail.json()).toEqual(expected);
  });

  test("references: search, resolve, backlinks, and refusing unpublished ones", async () => {
    const { call, studio } = await setup();
    const { id } = (await (await call("/api/posts", { method: "POST" })).json()) as { id: string };
    const detail = await studio.posts.get(id);
    const ref = (target: string) => ({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "postRef", attrs: { id: target } }] }],
    });
    await studio.posts.saveDraft(
      id,
      { ...detail.post, title: "Target", slug: "target" },
      detail.draftUpdatedAt,
    );
    await studio.posts.publish(id);

    const search = await call("/api/post-refs/search?q=targ");
    expect(await search.json()).toMatchObject({ items: [{ id, title: "Target" }] });
    const resolved = await call(`/api/post-refs?ids=${id},missing00`);
    expect(await resolved.json()).toEqual({
      items: [
        { id, title: "Target", slug: "target" },
        { id: "missing00", title: null, slug: null },
      ],
    });
    expect((await call("/api/post-refs?ids=")).status).toBe(400);

    const refused = await call("/api/notes", {
      method: "POST",
      body: json({ doc: ref("missing00"), tags: [] }),
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: ErrorCode.UNPUBLISHED_REFERENCE });
    const note = await call("/api/notes", {
      method: "POST",
      body: json({ doc: ref(id), tags: [] }),
    });
    expect(note.status).toBe(201);
    const backlinks = await call(`/api/posts/${id}/backlinks`);
    expect(await backlinks.json()).toMatchObject({ items: [{ kind: "note" }] });
  });
});
