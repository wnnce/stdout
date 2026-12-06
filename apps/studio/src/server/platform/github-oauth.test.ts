import { describe, expect, test } from "bun:test";
import { GitHubOAuth } from "./github-oauth";

const config = {
  clientId: "client",
  clientSecret: "secret",
  githubUrl: "https://github.test",
  apiUrl: "https://api.github.test",
};

function fakeGitHub(answers: { token?: object; user?: object; userStatus?: number }) {
  const seen: { url: string; body: unknown; auth: string | null }[] = [];
  const fetcher = async (url: string, init: RequestInit = {}) => {
    seen.push({
      url,
      body: init.body ? JSON.parse(String(init.body)) : null,
      auth: new Headers(init.headers).get("authorization"),
    });
    // Like GitHub, refuse requests without a User-Agent (the Workers runtime sends none).
    if (!new Headers(init.headers).get("user-agent")) return new Response(null, { status: 403 });
    if (url.endsWith("/login/oauth/access_token")) return Response.json(answers.token ?? {});
    return Response.json(answers.user ?? {}, { status: answers.userStatus ?? 200 });
  };
  return { fetcher, seen };
}

describe("GitHub OAuth", () => {
  test("the authorize URL carries the client, the callback and the state", () => {
    const url = new URL(new GitHubOAuth(config).authorizeUrl("s1", "https://studio.test/cb"));
    expect(url.origin + url.pathname).toBe("https://github.test/login/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client",
      redirect_uri: "https://studio.test/cb",
      state: "s1",
      allow_signup: "false",
    });
  });

  test("a code becomes the account that authorized it", async () => {
    const gh = fakeGitHub({ token: { access_token: "t" }, user: { id: 42, login: "me" } });
    const oauth = new GitHubOAuth(config, gh.fetcher);
    expect(await oauth.user("c1", "https://studio.test/cb")).toEqual({ id: 42, login: "me" });
    expect(gh.seen[0]?.body).toEqual({
      client_id: "client",
      client_secret: "secret",
      code: "c1",
      redirect_uri: "https://studio.test/cb",
    });
    expect(gh.seen[1]).toMatchObject({ url: "https://api.github.test/user", auth: "Bearer t" });
  });

  test("a refused code or a failed lookup is an error", async () => {
    const refused = fakeGitHub({ token: { error: "bad_verification_code" } });
    await expect(new GitHubOAuth(config, refused.fetcher).user("c", "u")).rejects.toThrow(
      "bad_verification_code",
    );
    const down = fakeGitHub({ token: { access_token: "t" }, userStatus: 502 });
    await expect(new GitHubOAuth(config, down.fetcher).user("c", "u")).rejects.toThrow("502");
  });
});
