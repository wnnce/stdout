import { expect, test } from "bun:test";
import type { Post, Site } from "@blog/content";
import { alternates, postJsonLd } from "./seo";

const site = { author: "Me" } as Site;
const origin = "https://blog.test";
const post = {
  slug: "hello",
  title: "</script><script>alert(1)</script>",
  publishedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-02T00:00:00Z",
  tags: ["Go"],
  cover: null,
} as unknown as Post;

test("every locale is an alternate, the default locale is x-default", () => {
  expect(alternates("/en/posts/hello", origin)).toEqual([
    { hreflang: "zh-CN", href: "https://blog.test/posts/hello" },
    { hreflang: "en", href: "https://blog.test/en/posts/hello" },
    { hreflang: "x-default", href: "https://blog.test/posts/hello" },
  ]);
});

test("JSON-LD cannot close its script element", () => {
  const json = postJsonLd(site, post, "en", "d", origin);
  expect(json).not.toContain("<");
  expect(JSON.parse(json)).toMatchObject({
    headline: post.title,
    url: "https://blog.test/en/posts/hello",
    inLanguage: "en",
  });
});
