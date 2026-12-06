import { describe, expect, test } from "bun:test";
import { parsePasswords, parseSiteEnv } from "./env";

describe("site environment", () => {
  test("defaults: this repository, no passwords, no dev fallback", () => {
    expect(parseSiteEnv({}, "/repo/apps/site")).toEqual({
      contentRoot: "/repo",
      passwords: {},
      devPasswords: false,
      host: "localhost",
      port: 4321,
      allowedHosts: [],
      ogCacheDir: "/repo/apps/site/node_modules/.cache/og",
    });
  });

  test("values from the environment", () => {
    const env = parseSiteEnv(
      {
        CONTENT_ROOT: "/elsewhere",
        ENCRYPTION_GROUPS: '{"friends": ["correct-horse-battery"]}',
        BLOG_DEV_PASSWORDS: "1",
        PORT: "4000",
        ALLOWED_HOSTS: "box, box.tailnet.ts.net,",
      },
      "/repo/apps/site",
    );
    expect(env).toMatchObject({
      contentRoot: "/elsewhere",
      passwords: { friends: ["correct-horse-battery"] },
      devPasswords: true,
      port: 4000,
      allowedHosts: ["box", "box.tailnet.ts.net"],
    });
  });

  test("a short password fails, naming its group", () => {
    expect(() => parsePasswords('{"friends": ["short"]}')).toThrow(
      'passwords need at least 12 characters (group "friends")',
    );
    expect(() => parsePasswords('{"friends": []}')).toThrow("ENCRYPTION_GROUPS must be");
    expect(() => parseSiteEnv({ BLOG_DEV_PASSWORDS: "yes" })).toThrow();
  });
});
