import { describe, expect, test } from "bun:test";
import { API_KEY_PREFIX, ApiKeys } from "./api-keys";
import { apiKeys as table } from "./db/schema";
import { openDb } from "./db/sqlite";

const key = { id: "k1", name: "agent", access: "write" as const, createdAt: 10, expiresAt: null };

describe("api keys", () => {
  test("only a hash and a short prefix are stored; the key finds itself", async () => {
    const db = openDb(":memory:");
    const keys = new ApiKeys(db);
    const { secret: token, prefix } = await keys.create(key);
    expect(token).toMatch(new RegExp(`^${API_KEY_PREFIX}[A-Za-z0-9_-]{43}$`));
    expect(prefix).toBe(token.slice(0, API_KEY_PREFIX.length + 4));
    const stored = JSON.stringify(await db.select().from(table).all());
    expect(stored).not.toContain(token.slice(API_KEY_PREFIX.length + 4));
    expect(await keys.find(token)).toEqual({ ...key, prefix, lastUsedAt: null });
    expect(await keys.find(`${API_KEY_PREFIX}nope`)).toBeNull();
  });

  test("a use is recorded only when the last one is older than `since`", async () => {
    const keys = new ApiKeys(openDb(":memory:"));
    const { secret: token } = await keys.create(key);
    await keys.touch("k1", 100, 50);
    await keys.touch("k1", 120, 90);
    expect((await keys.find(token))?.lastUsedAt).toBe(100);
    await keys.touch("k1", 300, 200);
    expect((await keys.find(token))?.lastUsedAt).toBe(300);
  });

  test("list newest first; delete says whether there was a key", async () => {
    const keys = new ApiKeys(openDb(":memory:"));
    await keys.create(key);
    await keys.create({ ...key, id: "k2", createdAt: 20 });
    expect((await keys.list()).map((k) => k.id)).toEqual(["k2", "k1"]);
    expect(await keys.delete("k1")).toBe(true);
    expect(await keys.delete("k1")).toBe(false);
    expect((await keys.list()).map((k) => k.id)).toEqual(["k2"]);
  });
});
