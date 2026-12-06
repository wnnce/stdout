import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { buildContractDocument } from "../src/server/http/openapi";
import { createStudio, createTestApp, tempRepo } from "../src/server/testing";
import { generateSchema, OPENAPI_FILE, SCHEMA_FILE, serializeDocument } from "./generate-api";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe("API contract", () => {
  test("built from the contracts, it matches what the app serves", async () => {
    root = await tempRepo();
    const app = createTestApp(createStudio(root));
    const served = await app.request("http://studio.test/api/openapi.json", {
      headers: { host: "studio.test" },
    });
    expect(served.status).toBe(200);
    expect(await served.json()).toEqual(buildContractDocument());
  });

  test("openapi.json and the client's schema.gen.ts are up to date (run `bun run generate:api`)", async () => {
    const document = serializeDocument();
    expect(await Bun.file(OPENAPI_FILE).text()).toBe(document);
    expect(await Bun.file(SCHEMA_FILE).text()).toBe(await generateSchema(document));
  }, 30_000);
});
