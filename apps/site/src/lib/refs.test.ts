import { expect, test } from "bun:test";
import type { Post } from "@blog/content";
import { backlinks } from "./refs";

const post = (id: string, refs: string[], locked = false) =>
  ({
    id,
    encryption: locked ? { group: "friends" } : null,
    doc: {
      type: "doc",
      content: [
        { type: "paragraph", content: refs.map((r) => ({ type: "postRef", attrs: { id: r } })) },
      ],
    },
  }) as unknown as Post;

test("backlinks: newest first, without locked sources or self references", () => {
  const posts = [post("c", ["a", "c"]), post("b", ["a"], true), post("a", ["c"])];
  const index = backlinks(posts);
  expect(index.get("a")?.map((p) => p.id)).toEqual(["c"]);
  expect(index.get("c")?.map((p) => p.id)).toEqual(["a"]);
  expect(index.has("b")).toBe(false);
});
