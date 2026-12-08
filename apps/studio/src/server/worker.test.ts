/** The Workers entry, over a fake D1 binding, fake assets and the fake GitHub API. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { serialize } from "@blog/content";
import { fakeD1 } from "./fake-d1";
import { fakeGitHub } from "./fake-github";
import { ErrorCode } from "./domain/errors";
import { SITE } from "./testing";
import worker, { type WorkerEnv } from "./worker";

const realFetch = globalThis.fetch;
const github = fakeGitHub({ "content/site.json": serialize(SITE) });
/** GitHub's OAuth endpoints (GITHUB_URL, GITHUB_API_URL below): every code is account 42. */
const oauth = (url: string): Response | null => {
  if (url === "https://github.test/login/oauth/access_token") {
    return Response.json({ access_token: "user-token" });
  }
  if (url === "https://api.github.test/user") return Response.json({ id: 42, login: "me" });
  return null;
};
beforeAll(() => {
  // The Worker's GitHubStore and login use the global fetch, as they do on Workers.
  globalThis.fetch = (async (input: string, init?: RequestInit) =>
    oauth(String(input)) ?? github.fetcher(input, init)) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

const env: WorkerEnv = {
  DB: fakeD1(),
  ASSETS: {
    fetch: async () =>
      new Response("<!doctype html>", { headers: { "content-type": "text/html" } }),
  },
  STUDIO_AUTH: "github",
  STUDIO_PUBLIC_URL: "https://studio.test",
  STUDIO_GITHUB_USER_ID: "42",
  STUDIO_OAUTH_CLIENT_ID: "client",
  STUDIO_OAUTH_CLIENT_SECRET: "secret",
  GITHUB_URL: "https://github.test",
  GITHUB_API_URL: "https://api.github.test",
  STUDIO_CONTENT_TOKEN: "token",
  CONTENT_REPO: "me/blog",
};

let session = "";
const request = (path: string, init: RequestInit = {}, host = "studio.test") =>
  worker.fetch(
    new Request(`https://${host}${path}`, {
      ...init,
      headers: {
        host,
        "x-studio": "1",
        // Like the studio's client: a JSON content type only with a body.
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
        ...(session ? { cookie: session } : {}),
        ...init.headers,
      },
    }),
    env,
  );
const cookie = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((c) => c.startsWith(`${name}=`))
    ?.split(";")[0] ?? "";

/** Logs in once through the OAuth flow; later calls carry the session. */
async function call(path: string, init: RequestInit = {}, host = "studio.test") {
  if (!session) {
    const start = await request("/api/auth/login?next=/");
    const state = new URL(start.headers.get("location") ?? "").searchParams.get("state");
    const callback = await request(`/api/auth/callback?code=c1&state=${state}`, {
      headers: { cookie: cookie(start, "studio_oauth") },
    });
    session = cookie(callback, "studio_session");
    expect(session).not.toBe("");
  }
  return request(path, init, host);
}

describe("worker", () => {
  // First: until a build succeeds, every request builds again.
  test("a bad configuration answers 500 naming the variable, not 1101", async () => {
    const response = await worker.fetch(new Request("https://studio.test/"), {
      ...env,
      STUDIO_PUBLIC_URL: "studio.test",
    });
    expect(response.status).toBe(500);
    expect(await response.text()).toContain("STUDIO_PUBLIC_URL");
  });

  test("refuses to run without a login: a Worker is public", async () => {
    const response = await worker.fetch(new Request("https://studio.test/"), {
      ...env,
      STUDIO_AUTH: "off",
    });
    expect(response.status).toBe(500);
    expect(await response.text()).toContain("STUDIO_AUTH must be github on Workers");
  });

  test("drafts go through D1, with the optimistic lock", async () => {
    const created = await call("/api/posts", { method: "POST" });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const detail = (await (await call(`/api/posts/${id}`)).json()) as {
      post: Record<string, unknown>;
      draftUpdatedAt: number;
    };
    const save = (expectedUpdatedAt: number) =>
      call(`/api/posts/${id}/draft`, {
        method: "PUT",
        body: JSON.stringify({ post: { ...detail.post, title: "On Workers" }, expectedUpdatedAt }),
      });
    expect((await save(detail.draftUpdatedAt)).status).toBe(200);
    expect((await save(detail.draftUpdatedAt)).status).toBe(409);
    const list = (await (await call("/api/posts")).json()) as { items: { title: string }[] };
    expect(list.items.map((p) => p.title)).toEqual(["On Workers"]);
  });

  test("serves the client from the assets with the security headers; /api stays JSON", async () => {
    const page = await call("/posts/abc");
    expect(await page.text()).toBe("<!doctype html>");
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    expect(page.headers.get("strict-transport-security")).toContain("max-age");
    const missing = await call("/api/nope");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: ErrorCode.NOT_FOUND });
  });

  test("only the public URL's host reaches the API", async () => {
    expect((await call("/api/posts", {}, "blog-studio.example.workers.dev")).status).toBe(403);
  });
});
