import { expect, test } from "bun:test";
import type { Post } from "@blog/content";
import { homeOrder, tagIndex } from "./content";

const post = (slug: string, tags: string[], pinned = false) => ({ slug, tags, pinned }) as Post;

test("tags are grouped by slug, most used first, then by name", () => {
  const posts = [post("a", ["Go", "Rust"]), post("b", ["go"]), post("c", ["Astro"])];
  expect(tagIndex(posts).map((t) => [t.name, t.posts.map((p) => p.slug)])).toEqual([
    ["Go", ["a", "b"]],
    ["Astro", ["c"]],
    ["Rust", ["a"]],
  ]);
});

test("the home page lists pinned posts first, keeping the given order", () => {
  const { pinned, rest } = homeOrder([post("a", []), post("b", [], true), post("c", [])]);
  expect(pinned.map((p) => p.slug)).toEqual(["b"]);
  expect(rest.map((p) => p.slug)).toEqual(["a", "c"]);
});
