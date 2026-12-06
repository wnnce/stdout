import { describe, expect, test } from "bun:test";
import { ErrorCode } from "../domain/errors";
import { openDb } from "../platform/db/sqlite";
import { Sessions } from "../platform/sessions";
import { silentLogger } from "../testing";
import { AuthService, SESSION_IDLE_MS, SESSION_MAX_MS, SESSION_RENEW_MS, safeNext } from "./auth";

const DAY = 24 * 60 * 60 * 1000;

function setup(user = { id: 42, login: "me" }, fails = false) {
  let time = Date.parse("2026-12-06T00:00:00Z");
  const calls: { code: string; redirectUri: string }[] = [];
  const auth = new AuthService({
    sessions: new Sessions(openDb(":memory:")),
    github: {
      oauth: {
        authorizeUrl: (state, redirectUri) =>
          `https://github.test/authorize?${state}&${redirectUri}`,
        user: async (code, redirectUri) => {
          calls.push({ code, redirectUri });
          if (fails) throw new Error("bad code");
          return user;
        },
      },
      allowedUserId: 42,
      publicUrl: "https://studio.test",
    },
    now: () => new Date(time),
    logger: silentLogger(),
  });
  const advance = (ms: number) => {
    time += ms;
  };
  return { auth, calls, advance, now: () => time };
}

describe("auth", () => {
  test("states are fresh and the callback is under the public URL", () => {
    const { auth } = setup();
    const a = auth.start();
    const b = auth.start();
    expect(a.state).not.toBe(b.state);
    expect(a.url).toContain("https://studio.test/api/auth/callback");
  });

  test("only the configured GitHub account gets a session", async () => {
    const ok = setup();
    const { token } = await ok.auth.finish("c1");
    expect(ok.calls).toEqual([
      { code: "c1", redirectUri: "https://studio.test/api/auth/callback" },
    ]);
    expect((await ok.auth.authenticate(token))?.session.login).toBe("me");

    const other = setup({ id: 7, login: "someone" });
    await expect(other.auth.finish("c1")).rejects.toMatchObject({
      status: 403,
      code: ErrorCode.LOGIN_NOT_ALLOWED,
    });
    await expect(setup(undefined, true).auth.finish("c1")).rejects.toMatchObject({
      status: 401,
      code: ErrorCode.LOGIN_FAILED,
    });
  });

  test("sessions slide 30 days with use, renewed at most daily, never past 90 days", async () => {
    const { auth, advance, now } = setup();
    const { token, expiresAt } = await auth.finish("c1");
    const start = now();
    expect(expiresAt).toBe(start + SESSION_IDLE_MS);

    advance(SESSION_RENEW_MS - 1);
    expect((await auth.authenticate(token))?.renewed).toBe(false);
    advance(1);
    const renewed = await auth.authenticate(token);
    expect(renewed?.renewed).toBe(true);
    expect(renewed?.session.expiresAt).toBe(now() + SESSION_IDLE_MS);

    // Used every 20 days, the session lives until 90 days after the login, not longer.
    for (let day = 21; day <= 81; day += 20) {
      advance(20 * DAY);
      expect(await auth.authenticate(token)).not.toBeNull();
    }
    expect((await auth.authenticate(token))?.session.expiresAt).toBe(start + SESSION_MAX_MS);
    advance(start + SESSION_MAX_MS - now());
    expect(await auth.authenticate(token)).toBeNull();
  });

  test("a session unused for 30 days ends; logout ends one, logout everywhere all", async () => {
    const { auth, advance } = setup();
    const idle = (await auth.finish("c1")).token;
    advance(SESSION_IDLE_MS);
    expect(await auth.authenticate(idle)).toBeNull();

    const a = (await auth.finish("c2")).token;
    const b = (await auth.finish("c3")).token;
    await auth.logout(a);
    expect(await auth.authenticate(a)).toBeNull();
    expect(await auth.authenticate(b)).not.toBeNull();
    await auth.logoutEverywhere();
    expect(await auth.authenticate(b)).toBeNull();
  });

  test("after login, only the studio's own pages are destinations", () => {
    expect(safeNext("/posts/abc?x=1")).toBe("/posts/abc?x=1");
    for (const bad of [
      undefined,
      "",
      "https://evil.test",
      "//evil.test",
      "/\\evil",
      "/api/posts",
      "/login",
    ]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});
