import { describe, expect, test } from "bun:test";
import { Cloudflare, CloudflareError } from "./cloudflare";

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
  readonly auth: string | null;
}

/** A fake API: `routes` maps "METHOD path" (after the account) to a status and result. */
function fake(routes: Record<string, { status?: number; result?: unknown; errors?: unknown[] }>) {
  const calls: Call[] = [];
  const fetcher = async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = url.replace("https://api.cloudflare.com/client/v4/accounts/acct", "");
    calls.push({
      method,
      url: path,
      body: init.body ? JSON.parse(String(init.body)) : null,
      auth: new Headers(init.headers).get("authorization"),
    });
    const route = routes[`${method} ${path}`];
    if (!route) return new Response("{}", { status: 404 });
    const status = route.status ?? 200;
    return Response.json(
      { success: status < 400, errors: route.errors ?? [], result: route.result ?? null },
      { status },
    );
  };
  return { calls, api: new Cloudflare("cf-token", "acct", fetcher) };
}

describe("Cloudflare", () => {
  test("the workers.dev subdomain, or null when the account has none", async () => {
    const { api, calls } = fake({ "GET /workers/subdomain": { result: { subdomain: "me" } } });
    expect(await api.workersSubdomain()).toBe("me");
    expect(calls[0]?.auth).toBe("Bearer cf-token");
    expect(await fake({}).api.workersSubdomain()).toBeNull();
  });

  test("an existing database is reused, by exact name", async () => {
    const { api, calls } = fake({
      "GET /d1/database?name=blog-studio": {
        result: [
          { uuid: "other", name: "blog-studio-old" },
          { uuid: "db-1", name: "blog-studio" },
        ],
      },
    });
    expect(await api.ensureDatabase("blog-studio")).toEqual({ id: "db-1", created: false });
    expect(calls).toHaveLength(1);
  });

  test("a missing database is created", async () => {
    const { api, calls } = fake({
      "GET /d1/database?name=blog-studio": { result: [] },
      "POST /d1/database": { result: { uuid: "db-2" } },
    });
    expect(await api.ensureDatabase("blog-studio")).toEqual({ id: "db-2", created: true });
    expect(calls[1]).toMatchObject({ method: "POST", body: { name: "blog-studio" } });
  });

  test("a refused token fails with Cloudflare's reason", async () => {
    const { api } = fake({
      "GET /workers/subdomain": {
        status: 403,
        errors: [{ code: 10000, message: "Authentication error" }],
      },
    });
    const error = await api.workersSubdomain().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CloudflareError);
    expect((error as Error).message).toContain("10000 Authentication error");
  });
});
