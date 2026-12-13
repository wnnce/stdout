import { describe, expect, test } from "bun:test";
import { parsePasswords, parseSiteEnv } from "./env";

describe("site environment", () => {
  test("defaults: the example content, a local address, no passwords, no dev fallback", () => {
    expect(parseSiteEnv({}, "/repo/apps/site")).toEqual({
      contentRoot: "/repo/examples",
      siteUrl: "http://localhost:4321",
      passwords: {},
      devPasswords: false,
      host: "localhost",
      port: 4321,
      allowedHosts: [],
      ogCacheDir: "/repo/apps/site/node_modules/.cache/og",
      analyticsToken: null,
      publicRepository: false,
    });
  });

  test("values from the environment", () => {
    const env = parseSiteEnv(
      {
        CONTENT_ROOT: "/elsewhere",
        SITE_URL: "https://blog.example.com/",
        ENCRYPTION_GROUPS: '{"friends": ["correct-horse-battery"]}',
        BLOG_DEV_PASSWORDS: "1",
        PORT: "4000",
        ALLOWED_HOSTS: "box, box.tailnet.ts.net,",
        SITE_ANALYTICS_TOKEN: " beacon-token ",
        CONTENT_REPOSITORY_PRIVATE: "false",
      },
      "/repo/apps/site",
    );
    expect(env).toMatchObject({
      contentRoot: "/elsewhere",
      siteUrl: "https://blog.example.com",
      passwords: { friends: ["correct-horse-battery"] },
      devPasswords: true,
      port: 4000,
      allowedHosts: ["box", "box.tailnet.ts.net"],
      analyticsToken: "beacon-token",
      publicRepository: true,
    });
  });

  test("a relative content root starts at the repository root", () => {
    expect(parseSiteEnv({ CONTENT_ROOT: "../blog-content" }, "/repo/apps/site").contentRoot).toBe(
      "/blog-content",
    );
  });

  test("a short password fails, naming its group", () => {
    expect(() => parsePasswords('{"friends": ["short"]}')).toThrow(
      'passwords need at least 12 characters (group "friends")',
    );
    expect(() => parsePasswords('{"friends": []}')).toThrow("ENCRYPTION_GROUPS must be");
    expect(() => parseSiteEnv({ BLOG_DEV_PASSWORDS: "yes" })).toThrow();
    expect(() => parseSiteEnv({ SITE_URL: "blog.example.com" })).toThrow();
  });
});
