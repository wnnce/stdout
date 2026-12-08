import { describe, expect, test } from "bun:test";
import { allows, type Caller } from "./access";

const key = (access: "read" | "write" | "publish"): Caller => ({
  kind: "key",
  keyId: "k",
  name: "agent",
  access,
});

describe("access", () => {
  test("levels include the ones below them", () => {
    expect(allows(key("publish"), "read")).toBe(true);
    expect(allows(key("publish"), "write")).toBe(true);
    expect(allows(key("write"), "read")).toBe(true);
    expect(allows(key("write"), "publish")).toBe(false);
    expect(allows(key("read"), "write")).toBe(false);
  });

  test("only the author is an owner; nobody needs nothing for public routes", () => {
    expect(allows(key("publish"), "owner")).toBe(false);
    expect(allows({ kind: "author", user: { login: "me", githubId: 1 } }, "owner")).toBe(true);
    expect(allows({ kind: "author", user: null }, "publish")).toBe(true);
    expect(allows(null, "read")).toBe(false);
    expect(allows(null, "public")).toBe(true);
  });
});
