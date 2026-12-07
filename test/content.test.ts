/**
 * The example content must load (schemas, file names, slugs, tags, groups) and cover what the
 * checks on the built site and the browser tests look for.
 */
import { describe, expect, test } from "bun:test";
import path from "node:path";
import { loadContent } from "@blog/content/load";
import { postRefs } from "@blog/document/refs";
import { ROOT } from "./source";

describe("examples/content", () => {
  test("is valid and covers locked posts, references and notes", async () => {
    const content = await loadContent(path.join(ROOT, "examples"));
    expect(content.site.title.length).toBeGreaterThan(0);
    expect(content.posts.some((post) => post.encryption)).toBe(true);
    // Rendered references are visible only in posts that are not locked.
    const open = content.posts.filter((post) => !post.encryption);
    expect(open.some((post) => postRefs(post.doc).length > 0)).toBe(true);
    expect(content.notes.length).toBeGreaterThan(0);
  });
});
