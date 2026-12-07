import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { ContentConflictError, ErrorCode, ValidationError } from "../domain/errors";
import { createStudio, SITE, tempRepo } from "../testing";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe("settings files", () => {
  test("are validated and guarded by the sha they were loaded with", async () => {
    root = await tempRepo();
    const { settings } = createStudio(root);
    const site = await settings.site();
    await expect(settings.saveSite({ ...site.data, timezone: "" }, site.sha)).rejects.toThrow(
      ValidationError,
    );
    const sha = await settings.saveSite({ ...site.data, title: "New" }, site.sha);
    const saved = await settings.site();
    expect(saved.data.title).toBe("New");
    // The returned sha is the one the store now has: the next save goes through with it.
    expect(saved.sha).toBe(sha);
    await expect(settings.saveSite({ ...site.data, title: "Old" }, site.sha)).rejects.toThrow(
      ContentConflictError,
    );

    expect(await settings.links()).toEqual({ data: [], sha: null });
    await settings.saveLinks([{ name: "A", url: "https://a.test" }], null);
    expect((await settings.links()).data[0]?.name).toBe("A");
  });

  test("without site.json the defaults are edited, and the first save creates it", async () => {
    root = await tempRepo({ "content/site.json": null });
    const { settings } = createStudio(root);
    const site = await settings.site();
    expect(site).toMatchObject({ data: { title: "stdout", timezone: "UTC" }, sha: null });
    await settings.saveSite({ ...site.data, title: "Mine" }, null);
    expect((await settings.site()).data.title).toBe("Mine");
  });

  test("an invalid site.json is reported", async () => {
    root = await tempRepo({ "content/site.json": { title: "" } });
    const { settings } = createStudio(root);
    await expect(settings.site()).rejects.toMatchObject({ code: ErrorCode.INVALID_CONTENT });
  });
});
