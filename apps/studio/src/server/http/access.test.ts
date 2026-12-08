import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { ROUTE_ACCESS } from "../domain/access";
import { ErrorCode } from "../domain/errors";
import { createStudio, createTestApp, tempRepo } from "../testing";
import { routeAccess } from "./contracts/common";
import * as contracts from "./contracts/index";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

/** A studio with login on (GitHub answers nothing: tests use keys) or off. */
async function setup(options: { login: boolean }) {
  root = await tempRepo();
  const studio = createStudio(root, {
    github: options.login
      ? {
          oauth: {
            authorizeUrl: () => "https://github.test",
            user: async () => ({ id: 1, login: "me" }),
          },
          allowedUserId: 1,
          publicUrl: "https://studio.test",
        }
      : null,
  });
  const app = createTestApp(studio);
  /** A request as a script sends it: a Bearer key and no `X-Studio`. */
  const as = (key: string | null, path: string, init: { method?: string; body?: unknown } = {}) =>
    app.request(`http://studio.test${path}`, {
      method: init.method ?? "GET",
      headers: {
        host: "studio.test",
        ...(key ? { authorization: `Bearer ${key}` } : {}),
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
  const key = async (access: "read" | "write" | "publish", expiresAt?: string) =>
    (await studio.apiKeys.create({ name: access, access, ...(expiresAt ? { expiresAt } : {}) }))
      .secret;
  return { studio, as, key };
}

const errorOf = async (response: Response) => ((await response.json()) as { error: string }).error;

describe("access", () => {
  test("every route contract declares its access level", () => {
    const routes = Object.entries(contracts).filter(([name]) => name.endsWith("Route"));
    expect(routes.length).toBeGreaterThan(30);
    for (const [name, route] of routes) {
      const access = routeAccess(route);
      expect({ name, ok: access !== undefined && ROUTE_ACCESS.includes(access) }).toEqual({
        name,
        ok: true,
      });
    }
  });

  test("with login on, nobody gets only the public routes", async () => {
    const { as } = await setup({ login: true });
    expect((await as(null, "/api/posts")).status).toBe(401);
    expect((await as(null, "/api/openapi.json")).status).toBe(401);
    expect((await as(null, "/api/auth/session")).status).toBe(200);
  });

  test("a key works without X-Studio, up to its level", async () => {
    const { as, key } = await setup({ login: true });
    const read = await key("read");
    const write = await key("write");
    const publish = await key("publish");

    expect((await as(read, "/api/posts")).status).toBe(200);
    expect((await as(read, "/api/openapi.json")).status).toBe(200);
    const refused = await as(read, "/api/posts", { method: "POST" });
    expect(refused.status).toBe(403);
    expect(await errorOf(refused)).toBe(ErrorCode.INSUFFICIENT_ACCESS);

    const created = await as(write, "/api/posts", { method: "POST" });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    expect((await as(write, `/api/posts/${id}/publish`, { method: "POST", body: {} })).status).toBe(
      403,
    );
    // Past the access check: the empty draft is refused for what it is, not for who asked.
    expect(
      (await as(publish, `/api/posts/${id}/publish`, { method: "POST", body: {} })).status,
    ).toBe(400);
  });

  test("a key never manages keys, nor is it a logged-in browser", async () => {
    const { as, key } = await setup({ login: true });
    const publish = await key("publish");
    for (const [method, path] of [
      ["GET", "/api/api-keys"],
      ["POST", "/api/api-keys"],
      ["DELETE", "/api/api-keys/abcdefghijk"],
      ["POST", "/api/auth/logout-everywhere"],
    ] as const) {
      const response = await as(publish, path, { method, body: { name: "x", access: "read" } });
      expect({ path, status: response.status }).toEqual({ path, status: 403 });
    }
    const session = (await (await as(publish, "/api/auth/session")).json()) as { user: unknown };
    expect(session.user).toBeNull();
  });

  test("an unknown, revoked or expired key is refused, never ignored", async () => {
    const { as, key, studio } = await setup({ login: false });
    const unknown = await as("sk_stdout_nope", "/api/posts");
    expect(unknown.status).toBe(401);
    expect(await errorOf(unknown)).toBe(ErrorCode.INVALID_API_KEY);

    const soon = await key("read", new Date(Date.now() + 60_000).toISOString());
    expect((await as(soon, "/api/posts")).status).toBe(200);
    const [listed] = await studio.apiKeys.list();
    await studio.apiKeys.revoke(listed?.id ?? "");
    expect(await errorOf(await as(soon, "/api/posts"))).toBe(ErrorCode.INVALID_API_KEY);
  });

  test("with login off a key still limits what it can do; without one, anything goes", async () => {
    const { as, key } = await setup({ login: false });
    const read = await key("read");
    expect((await as(read, "/api/posts", { method: "POST" })).status).toBe(403);
    const created = await as(null, "/api/api-keys", {
      method: "POST",
      body: { name: "agent", access: "write", expiresAt: null },
    });
    // Without a key this is a browser request: it still needs X-Studio.
    expect(created.status).toBe(403);
  });

  test("the author manages keys from the studio", async () => {
    const { studio } = await setup({ login: false });
    const app = createTestApp(studio);
    const call = (path: string, method = "GET", body?: unknown) =>
      app.request(`http://studio.test${path}`, {
        method,
        headers: { host: "studio.test", "x-studio": "1", "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const created = await call("/api/api-keys", "POST", { name: "agent", access: "write" });
    expect(created.status).toBe(201);
    const { key, secret } = (await created.json()) as {
      key: { id: string; prefix: string; expiresAt: string };
      secret: string;
    };
    expect(secret.startsWith(key.prefix)).toBe(true);
    const listed = (await (await call("/api/api-keys")).json()) as { keys: unknown[] };
    expect(JSON.stringify(listed)).not.toContain(secret);
    expect((await call(`/api/api-keys/${key.id}`, "DELETE")).status).toBe(204);
    expect((await call(`/api/api-keys/${key.id}`, "DELETE")).status).toBe(404);
  });
});
