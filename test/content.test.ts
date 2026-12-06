/** The repository's own content must load: schemas, file names, slugs, tags, groups. */
import { describe, expect, test } from "bun:test";
import { loadContent } from "@blog/content/load";
import { ROOT } from "./source";

describe("content/", () => {
  test("is valid", async () => {
    const content = await loadContent(ROOT);
    expect(content.site.title.length).toBeGreaterThan(0);
  });
});
