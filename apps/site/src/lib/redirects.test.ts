import { describe, expect, test } from "bun:test";
import { postSchema } from "@blog/content";
import { redirectsFile } from "./redirects";

const post = (slug: string, aliases: string[]) =>
  postSchema.parse({
    id: `${slug}00000`.slice(0, 8),
    slug,
    aliases,
    title: slug,
    publishedAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    doc: { type: "doc", content: [] },
  });

describe("redirects", () => {
  test("each old slug moves permanently to the current one, in every locale", () => {
    expect(redirectsFile([post("third", ["first", "second"]), post("other", [])])).toBe(
      [
        "/posts/first /posts/third 301",
        "/en/posts/first /en/posts/third 301",
        "/posts/second /posts/third 301",
        "/en/posts/second /en/posts/third 301",
        "",
      ].join("\n"),
    );
    expect(redirectsFile([post("other", [])])).toBe("");
  });
});
