import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import type { Doc, DocNode } from "@blog/document";
import { ErrorCode } from "../domain/errors";
import { createStudio, doc, tempRepo } from "../testing";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const ref = (id: string): DocNode => ({ type: "postRef", attrs: { id } });
const body = (...content: DocNode[]): Doc => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

const published = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  slug: id,
  title: `Title of ${id}`,
  tags: [],
  publishedAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  doc: doc(id),
  ...fields,
});

async function setup() {
  root = await tempRepo({
    "content/series.json": [{ id: "seriesaa", slug: "demo", title: "演示系列" }],
    "content/categories.json": [{ id: "secret01", slug: "secret", name: "私密", private: true }],
    "content/posts/live0001.json": published("live0001", { slug: "live-one" }),
    "content/posts/hide0001.json": published("hide0001", { category: "secret01" }),
    "content/posts/main0001.json": published("main0001", {
      slug: "main-post",
      title: "Published title",
      tags: ["Go", "测试"],
      series: "seriesaa",
      summary: 'A "quoted" summary',
      doc: doc("published body"),
    }),
  });
  return createStudio(root);
}

describe("exporting a post as Markdown", () => {
  test("the latest version with front matter; references link to the site when it shows them", async () => {
    const studio = await setup();
    const { id: draftId } = await studio.posts.create({ title: "Only a draft" });
    const text = (value: string): DocNode => ({ type: "text", text: value });
    await studio.posts.update(
      "main0001",
      {
        title: "Edited title",
        doc: body(
          text("see "),
          ref("live0001"),
          text(", "),
          ref("hide0001"),
          text(", "),
          ref(draftId),
          text(", "),
          ref("gone0001"),
          { type: "text", text: " u", marks: [{ type: "underline" }] },
        ),
      },
      null,
    );

    const file = await studio.exporter.post("main0001", { html: true });

    expect(file.filename).toBe("main-post.md");
    expect(file.markdown).toBe(
      [
        "---",
        'title: "Edited title"',
        'slug: "main-post"',
        'date: "2026-01-01T00:00:00Z"',
        'tags: ["Go","测试"]',
        'series: "演示系列"',
        'summary: "A \\"quoted\\" summary"',
        "---",
        "",
        "see [Title of live0001](https://blog.test/posts/live-one), Title of hide0001, Only a draft, 文章不可用<u> u</u>",
        "",
      ].join("\n"),
    );
    // Plain Markdown: the same file without the inline HTML.
    const plain = await studio.exporter.post("main0001", { html: false });
    expect(plain.markdown).toBe(file.markdown.replace("<u> u</u>", " u"));
  });

  test("without a draft, the published post; empty fields are left out", async () => {
    const studio = await setup();
    const { markdown } = await studio.exporter.post("live0001", { html: true });
    expect(markdown).toBe(
      [
        "---",
        'title: "Title of live0001"',
        'slug: "live-one"',
        'date: "2026-01-01T00:00:00Z"',
        "---",
        "",
        "live0001",
        "",
      ].join("\n"),
    );
  });

  test("a draft whose slug is not valid yet is named by its id", async () => {
    const studio = await setup();
    const { id } = await studio.posts.create({ title: "New", slug: "Not A Slug" });
    const file = await studio.exporter.post(id, { html: true });
    expect(file.filename).toBe(`${id}.md`);
    expect(file.markdown).toStartWith('---\ntitle: "New"\nslug: "Not A Slug"\n---\n');
  });

  test("a post that does not exist", async () => {
    const studio = await setup();
    await expect(studio.exporter.post("nope0001", { html: true })).rejects.toMatchObject({
      code: ErrorCode.POST_NOT_FOUND,
    });
  });
});
