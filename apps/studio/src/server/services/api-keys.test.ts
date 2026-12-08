import { describe, expect, test } from "bun:test";
import { ErrorCode } from "../domain/errors";
import { ApiKeys } from "../platform/api-keys";
import { openDb } from "../platform/db/sqlite";
import { silentLogger } from "../testing";
import { AccessService } from "./access";
import { API_KEY_DEFAULT_MS, API_KEY_TOUCH_MS, ApiKeyService } from "./api-keys";

const START = Date.parse("2026-12-07T00:00:00Z");

/** Keys over an in-memory table, with a clock the test moves by hand. */
function service() {
  let now = START;
  const stored = new ApiKeys(openDb(":memory:"));
  const touches: number[] = [];
  const touch = stored.touch.bind(stored);
  stored.touch = async (id, at, since) => {
    touches.push(at);
    await touch(id, at, since);
  };
  const keys = new ApiKeyService({
    keys: stored,
    now: () => new Date(now),
    logger: silentLogger(),
  });
  return { keys, touches, advance: (ms: number) => (now += ms) };
}

describe("api key service", () => {
  test("a new key lasts 90 days unless told otherwise; null never expires", async () => {
    const { keys } = service();
    const plain = await keys.create({ name: " agent ", access: "write" });
    expect(plain.key).toMatchObject({ name: "agent", access: "write", expired: false });
    expect(plain.key.expiresAt).toBe(new Date(START + API_KEY_DEFAULT_MS).toISOString());
    expect(plain.secret.startsWith(plain.key.prefix)).toBe(true);
    const forever = await keys.create({ name: "cron", access: "read", expiresAt: null });
    expect(forever.key.expiresAt).toBeNull();
    await expect(keys.create({ name: " ", access: "read" })).rejects.toThrow("名字");
    await expect(
      keys.create({ name: "x", access: "read", expiresAt: "2020-01-01T00:00:00Z" }),
    ).rejects.toThrow("将来");
  });

  test("a key stands for its caller until it expires or is revoked", async () => {
    const { keys, advance } = service();
    const { key, secret } = await keys.create({
      name: "agent",
      access: "publish",
      expiresAt: new Date(START + 1000).toISOString(),
    });
    expect(await keys.verify(secret)).toEqual({
      kind: "key",
      keyId: key.id,
      name: "agent",
      access: "publish",
    });
    advance(1000);
    await expect(keys.verify(secret)).rejects.toMatchObject({ code: ErrorCode.API_KEY_EXPIRED });
    expect((await keys.list())[0]?.expired).toBe(true);
    await keys.revoke(key.id);
    await expect(keys.verify(secret)).rejects.toMatchObject({ code: ErrorCode.INVALID_API_KEY });
    await expect(keys.revoke(key.id)).rejects.toMatchObject({
      code: ErrorCode.API_KEY_NOT_FOUND,
    });
  });

  test("uses are recorded at most once an hour, without a write in between", async () => {
    const { keys, touches, advance } = service();
    const { secret } = await keys.create({ name: "agent", access: "read", expiresAt: null });
    await keys.verify(secret);
    const first = (await keys.list())[0]?.lastUsedAt;
    expect(first).toBe(new Date(START).toISOString());
    advance(API_KEY_TOUCH_MS - 1);
    await keys.verify(secret);
    expect((await keys.list())[0]?.lastUsedAt).toBe(first);
    advance(2);
    await keys.verify(secret);
    expect((await keys.list())[0]?.lastUsedAt).not.toBe(first);
    expect(touches).toEqual([START, START + API_KEY_TOUCH_MS + 1]);
  });
});

describe("access service", () => {
  const author = { kind: "author", user: { login: "me", githubId: 1 } } as const;
  const session = (renewed: boolean) => ({
    session: { githubId: 1, login: "me", createdAt: 0, renewedAt: 0, expiresAt: 99 },
    renewed,
  });

  test("a key wins, even with login off; a bad key is refused", async () => {
    const { keys } = service();
    const { secret } = await keys.create({ name: "agent", access: "read" });
    for (const mode of ["github", "off"] as const) {
      const access = new AccessService({
        auth: { mode, authenticate: async () => session(false) },
        keys,
      });
      const { caller } = await access.identify({ bearer: secret, session: "s" });
      expect(caller).toMatchObject({ kind: "key", access: "read" });
      await expect(access.identify({ bearer: "nope", session: "s" })).rejects.toMatchObject({
        code: ErrorCode.INVALID_API_KEY,
      });
    }
  });

  test("without a key: the session's author, anyone with login off, or nobody", async () => {
    const { keys } = service();
    const github = (found: ReturnType<typeof session> | null) =>
      new AccessService({ auth: { mode: "github", authenticate: async () => found }, keys });
    expect(await github(session(false)).identify({ bearer: null, session: "s" })).toEqual({
      caller: author,
      session: null,
    });
    expect(await github(session(true)).identify({ bearer: null, session: "s" })).toEqual({
      caller: author,
      session: { renewedUntil: 99 },
    });
    expect(await github(null).identify({ bearer: null, session: "s" })).toEqual({
      caller: null,
      session: "clear",
    });
    expect(await github(null).identify({ bearer: null, session: null })).toEqual({
      caller: null,
      session: null,
    });
    const off = new AccessService({ auth: { mode: "off", authenticate: async () => null }, keys });
    expect((await off.identify({ bearer: null, session: null })).caller).toEqual({
      kind: "author",
      user: null,
    });
  });
});
