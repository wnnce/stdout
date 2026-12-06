import { describe, expect, test } from "bun:test";
import { openDb } from "./db/sqlite";
import { sessions as table } from "./db/schema";
import { Sessions } from "./sessions";

const session = { githubId: 1, login: "me", createdAt: 0, renewedAt: 0, expiresAt: 100 };

describe("sessions", () => {
  test("only a hash of the token is stored; the token finds its session", async () => {
    const db = openDb(":memory:");
    const sessions = new Sessions(db);
    const token = await sessions.create(session);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(await db.select().from(table).all())).not.toContain(token);
    expect(await sessions.find(token)).toEqual(session);
    expect(await sessions.find("not-a-token")).toBeNull();
  });

  test("renew, delete one, delete expired, delete all", async () => {
    const sessions = new Sessions(openDb(":memory:"));
    const a = await sessions.create(session);
    const b = await sessions.create({ ...session, expiresAt: 500 });
    const c = await sessions.create({ ...session, expiresAt: 900 });
    await sessions.renew(a, 50, 150);
    expect(await sessions.find(a)).toMatchObject({ renewedAt: 50, expiresAt: 150 });
    await sessions.delete(a);
    expect(await sessions.find(a)).toBeNull();
    await sessions.deleteExpired(500);
    expect(await sessions.find(b)).toBeNull();
    expect(await sessions.find(c)).not.toBeNull();
    await sessions.deleteAll();
    expect(await sessions.find(c)).toBeNull();
  });
});
