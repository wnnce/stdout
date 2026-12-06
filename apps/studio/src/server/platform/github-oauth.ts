import { USER_AGENT } from "./user-agent";

/** A GitHub account as the login needs it. */
export interface GitHubUser {
  readonly id: number;
  readonly login: string;
}

export interface GitHubOAuthConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  /** https://github.com (the authorize and token endpoints). */
  readonly githubUrl: string;
  /** https://api.github.com (the user endpoint). */
  readonly apiUrl: string;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * GitHub's OAuth web flow for an OAuth App: send the browser to `authorizeUrl`, then trade the
 * code GitHub returns for a token and read who it belongs to. The token is used for that one
 * request and dropped; the studio asks for no scopes.
 */
export class GitHubOAuth {
  constructor(
    private readonly config: GitHubOAuthConfig,
    // A wrapper, not `fetch` itself: Workers refuse `fetch` called as a method of another object.
    private readonly fetcher: Fetch = (input, init) => fetch(input, init),
  ) {}

  authorizeUrl(state: string, redirectUri: string): string {
    const url = new URL("/login/oauth/authorize", this.config.githubUrl);
    url.searchParams.set("client_id", this.config.clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    url.searchParams.set("allow_signup", "false");
    return url.href;
  }

  /** The account that authorized `code`. Throws when GitHub refuses the code. */
  async user(code: string, redirectUri: string): Promise<GitHubUser> {
    const tokenResponse = await this.fetcher(
      new URL("/login/oauth/access_token", this.config.githubUrl).href,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": USER_AGENT,
        },
        body: JSON.stringify({
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      },
    );
    // GitHub answers a bad code with 200 and an `error` field.
    const token = (await tokenResponse.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
    };
    if (!tokenResponse.ok || !token.access_token) {
      throw new Error(`GitHub refused the code: ${token.error ?? tokenResponse.status}`);
    }
    const userResponse = await this.fetcher(new URL("/user", this.config.apiUrl).href, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token.access_token}`,
        "User-Agent": USER_AGENT,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!userResponse.ok) throw new Error(`GitHub user lookup failed: ${userResponse.status}`);
    const user = (await userResponse.json()) as { id?: unknown; login?: unknown };
    if (typeof user.id !== "number" || typeof user.login !== "string") {
      throw new Error("GitHub returned no user");
    }
    return { id: user.id, login: user.login };
  }
}
