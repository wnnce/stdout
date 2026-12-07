import { describe, expect, test } from "bun:test";
import { readSettings } from "./settings";

const env = {
  GITHUB_REPOSITORY: "me/blog",
  GITHUB_REPOSITORY_OWNER_ID: "42",
  BLOG_CONTENT_ROOT: "/work/blog/.",
  GITHUB_ACTION_PATH: "/actions/code",
  RUNNER_TEMP: "/tmp/runner",
};

describe("action settings", () => {
  test("secrets and variables together; a secret wins, blanks and non-strings are unset", () => {
    const settings = readSettings({
      ...env,
      BLOG_SECRETS: JSON.stringify({ A: "secret", B: "", github_token: "x", N: 1 }),
      BLOG_VARS: JSON.stringify({ A: "var", C: "c" }),
    });
    expect(settings.values).toEqual({ A: "secret", C: "c", github_token: "x" });
    expect(settings).toMatchObject({ branch: "main", dryRun: false, summaryFile: null });
  });

  test("a bad environment names the variable, not its value", () => {
    const run = () => readSettings({ ...env, BLOG_SECRETS: '["sk-secret"]' });
    expect(run).toThrow("BLOG_SECRETS: must be a JSON object");
    expect(run).not.toThrow("sk-secret");
    expect(() => readSettings({ ...env, GITHUB_REPOSITORY: "nope" })).toThrow("GITHUB_REPOSITORY");
  });
});
