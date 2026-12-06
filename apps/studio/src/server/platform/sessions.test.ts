import { describe, expect, test } from "bun:test";
import { openDb } from "./db/client";
import { sessions as table } from "./db/schema";
import { Sessions } from "./sessions";

const session = { githubId: 1, login: "me", createdAt: 0, renewedAt: 0, expiresAt: 100 };

describe("sessions", () => {
  test("only a hash of the token is stored; the token finds its session", () => {
    const db = openDb(":memory:");
    const sessions = new Sessions(db);
    const token = sessions.create(session);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(db.select().from(table).all())).not.toContain(token);
    expect(sessions.find(token)).toEqual(session);
    expect(sessions.find("not-a-token")).toBeNull();
  });

  test("renew, delete one, delete expired, delete all", () => {
    const sessions = new Sessions(openDb(":memory:"));
    const a = sessions.create(session);
    const b = sessions.create({ ...session, expiresAt: 500 });
    const c = sessions.create({ ...session, expiresAt: 900 });
    sessions.renew(a, 50, 150);
    expect(sessions.find(a)).toMatchObject({ renewedAt: 50, expiresAt: 150 });
    sessions.delete(a);
    expect(sessions.find(a)).toBeNull();
    sessions.deleteExpired(500);
    expect(sessions.find(b)).toBeNull();
    expect(sessions.find(c)).not.toBeNull();
    sessions.deleteAll();
    expect(sessions.find(c)).toBeNull();
  });
});
