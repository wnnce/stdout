import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { ErrorCode } from "../domain/errors";
import { createStudio, doc, tempRepo } from "../testing";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe("about page", () => {
  test("draft, conflict on a stale save, publish", async () => {
    root = await tempRepo();
    const { about } = createStudio(root);
    const page = await about.get();
    expect(page.published).toBe(false);
    await about.saveDraft(doc("关于我"), page.draftUpdatedAt);
    await expect(about.saveDraft(doc("别处"), page.draftUpdatedAt)).rejects.toMatchObject({
      code: ErrorCode.DRAFT_CONFLICT,
    });
    await about.publish();
    const published = JSON.parse(await Bun.file(join(root, "content/pages/about.json")).text());
    expect(published.doc).toEqual(doc("关于我"));
    expect(await about.get()).toMatchObject({ draftUpdatedAt: null, published: true });
  });
});
