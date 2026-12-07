import { describe, expect, test } from "bun:test";
import { parseEnv } from "./config";

const github = {
  STUDIO_AUTH: "github",
  STUDIO_PUBLIC_URL: "https://studio.test",
  STUDIO_GITHUB_USER_ID: "42",
  STUDIO_OAUTH_CLIENT_ID: "client",
  STUDIO_OAUTH_CLIENT_SECRET: "secret",
};

describe("config", () => {
  test("production must choose its login explicitly", () => {
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow("STUDIO_AUTH must be set");
    expect(parseEnv({ NODE_ENV: "production", STUDIO_AUTH: "off" }).STUDIO_AUTH).toBe("off");
    expect(parseEnv({}).STUDIO_AUTH).toBeUndefined();
  });

  test("GitHub login needs every one of its settings", () => {
    expect(parseEnv({ NODE_ENV: "production", ...github }).STUDIO_GITHUB_USER_ID).toBe(42);
    expect(() => parseEnv({ ...github, STUDIO_OAUTH_CLIENT_SECRET: undefined })).toThrow(
      "STUDIO_OAUTH_CLIENT_SECRET",
    );
    expect(() => parseEnv({ ...github, STUDIO_PUBLIC_URL: "ftp://studio.test" })).toThrow();
  });

  test("GitHub content needs the repository and its token", () => {
    expect(() => parseEnv({ CONTENT_STORE: "github", CONTENT_REPO: "me/blog" })).toThrow(
      "CONTENT_STORE=github needs STUDIO_CONTENT_TOKEN and CONTENT_REPO",
    );
    const env = parseEnv({
      CONTENT_STORE: "github",
      CONTENT_REPO: "me/blog",
      STUDIO_CONTENT_TOKEN: "t",
    });
    expect(env).toMatchObject({ CONTENT_BRANCH: "main", SITE_URL: "http://localhost:4321" });
  });

  test("errors name each bad variable but never show its value", () => {
    const run = () =>
      parseEnv({ ...github, STUDIO_GITHUB_USER_ID: "not-a-number", S3_ENDPOINT: "sk-secret" });
    expect(run).toThrow("STUDIO_GITHUB_USER_ID: ");
    expect(run).toThrow("S3_ENDPOINT: ");
    expect(run).not.toThrow("sk-secret");
  });
});
