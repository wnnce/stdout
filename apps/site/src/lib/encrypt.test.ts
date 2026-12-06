import { describe, expect, test } from "bun:test";
import { parsePasswords } from "./encrypt";

describe("build passwords", () => {
  test("groups map to their passwords", () => {
    expect(parsePasswords(undefined)).toEqual({});
    expect(parsePasswords('{"friends": ["correct-horse-battery"]}')).toEqual({
      friends: ["correct-horse-battery"],
    });
  });

  test("a short password fails the build, naming its group", () => {
    expect(() => parsePasswords('{"friends": ["short"]}')).toThrow(
      'passwords need at least 12 characters (group "friends")',
    );
    expect(() => parsePasswords('{"friends": []}')).toThrow("ENCRYPTION_GROUPS must be");
  });
});
