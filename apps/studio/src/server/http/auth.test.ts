import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { ErrorCode } from "../domain/errors";
import { createStudio, tempRepo } from "../testing";
import { createApp } from "./app";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

/** A studio with GitHub login; GitHub answers every code with the account `githubId`. */
async function setup(options: { githubId?: number; https?: boolean; off?: boolean } = {}) {
  root = await tempRepo();
  const studio = createStudio(root, {
    github: options.off
      ? null
      : {
          oauth: {
            authorizeUrl: (state, redirectUri) =>
              `https://github.test/login/oauth/authorize?state=${state}&redirect_uri=${redirectUri}`,
            user: async () => ({ id: options.githubId ?? 42, login: "me" }),
          },
          allowedUserId: 42,
          publicUrl: "https://studio.test",
        },
  });
  const app = createApp({ ...studio, https: options.https ?? false, hosts: ["studio.test"] });
  const call = (path: string, init: { method?: string; cookie?: string } = {}) =>
    app.request(`http://studio.test${path}`, {
      method: init.method ?? "GET",
      headers: {
        host: "studio.test",
        "x-studio": "1",
        ...(init.cookie ? { cookie: init.cookie } : {}),
      },
    });
  /** The `name=value` part of a Set-Cookie for `name`. */
  const cookie = (response: Response, name: string) =>
    response.headers
      .getSetCookie()
      .find((c) => c.startsWith(`${name}=`))
      ?.split(";")[0] ?? "";
  /** Logs in through /login and /callback; returns the session cookie and the final redirect. */
  const login = async (next = "/posts/abc") => {
    const start = await call(`/api/auth/login?next=${encodeURIComponent(next)}`);
    const state = new URL(start.headers.get("location") ?? "").searchParams.get("state");
    const callback = await call(`/api/auth/callback?code=c1&state=${state}`, {
      cookie: cookie(start, "studio_oauth"),
    });
    return { start, callback, session: cookie(callback, "studio_session") };
  };
  return { app, call, cookie, login };
}

describe("login with GitHub", () => {
  test("without a session the API answers 401, except the login state", async () => {
    const { call } = await setup();
    for (const path of ["/api/posts", "/api/openapi.json", "/api/status"]) {
      const response = await call(path);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: ErrorCode.UNAUTHORIZED });
    }
    expect(await (await call("/api/auth/session")).json()).toEqual({ mode: "github", user: null });
  });

  test("login: to GitHub with a state, back with a session, then to the page asked for", async () => {
    const { call, login } = await setup();
    const { start, callback, session } = await login();
    expect(start.status).toBe(302);
    expect(start.headers.get("location")).toStartWith("https://github.test/login/oauth/authorize");
    const stateCookie = start.headers.getSetCookie().find((c) => c.startsWith("studio_oauth="));
    expect(stateCookie).toContain("HttpOnly");
    expect(stateCookie).toContain("SameSite=Lax");

    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe("/posts/abc");
    const sessionCookie = callback.headers
      .getSetCookie()
      .find((c) => c.startsWith("studio_session="));
    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("SameSite=Strict");
    expect(sessionCookie).not.toContain("Secure");

    expect((await call("/api/posts", { cookie: session })).status).toBe(200);
    expect(await (await call("/api/auth/session", { cookie: session })).json()).toEqual({
      mode: "github",
      user: { login: "me", githubId: 42 },
    });
  });

  test("a wrong state, another account, or a foreign next all fail safely", async () => {
    const { call, cookie } = await setup();
    const start = await call("/api/auth/login");
    const forged = await call("/api/auth/callback?code=c1&state=forged", {
      cookie: cookie(start, "studio_oauth"),
    });
    expect(forged.headers.get("location")).toBe(`/login?error=${ErrorCode.LOGIN_FAILED}`);
    expect(forged.headers.getSetCookie().some((c) => c.startsWith("studio_session="))).toBe(false);

    const stranger = await setup({ githubId: 7 });
    const { callback } = await stranger.login();
    expect(callback.headers.get("location")).toBe(`/login?error=${ErrorCode.LOGIN_NOT_ALLOWED}`);

    const elsewhere = await setup();
    expect((await elsewhere.login("//evil.test")).callback.headers.get("location")).toBe("/");
  });

  test("logout ends this session; logout everywhere ends them all", async () => {
    const { call, login } = await setup();
    const one = (await login()).session;
    const two = (await login()).session;
    expect((await call("/api/auth/logout", { method: "POST", cookie: one })).status).toBe(204);
    expect((await call("/api/posts", { cookie: one })).status).toBe(401);
    expect((await call("/api/posts", { cookie: two })).status).toBe(200);
    await call("/api/auth/logout-everywhere", { method: "POST", cookie: two });
    expect((await call("/api/posts", { cookie: two })).status).toBe(401);
  });

  test("over HTTPS cookies are Secure and HSTS is sent; framing is refused everywhere", async () => {
    const { login, call } = await setup({ https: true });
    const { callback } = await login();
    expect(callback.headers.getSetCookie().join()).toContain("Secure");
    expect(callback.headers.get("strict-transport-security")).toContain("max-age=");
    const page = await call("/api/auth/session");
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  test("login attempts are rate limited", async () => {
    const { call } = await setup();
    const statuses = [];
    for (let i = 0; i < 31; i++) statuses.push((await call("/api/auth/login")).status);
    expect(statuses.slice(0, 30).every((s) => s === 302)).toBe(true);
    expect(statuses[30]).toBe(429);
  });

  test("with STUDIO_AUTH=off there is no login", async () => {
    const { call } = await setup({ off: true });
    expect((await call("/api/posts")).status).toBe(200);
    expect(await (await call("/api/auth/session")).json()).toEqual({ mode: "off", user: null });
    expect((await call("/api/auth/login?next=/notes")).headers.get("location")).toBe("/notes");
  });
});
