import { describe, expect, test } from "bun:test";
import {
  decryptWithKey,
  decryptWithPassword,
  deriveGroupKey,
  encrypt,
  fromBase64,
  groupSalt,
  isPayload,
  toBase64,
} from "./index";

const ITERATIONS = 1000; // fast for tests; production uses PBKDF2_ITERATIONS

async function setup(passwords: string[]) {
  const salt = await groupSalt("https://blog.test", "friends");
  const groupKeys = await Promise.all(passwords.map((p) => deriveGroupKey(p, salt, ITERATIONS)));
  return { salt, groupKeys };
}

describe("encrypted posts", () => {
  test("round trip with the password", async () => {
    const { salt, groupKeys } = await setup(["correct horse battery staple"]);
    const payload = await encrypt("<p>秘密</p>", {
      group: "friends",
      salt,
      groupKeys,
      iterations: ITERATIONS,
    });
    expect(payload.ciphertext).not.toContain("秘密");
    const opened = await decryptWithPassword(payload, "correct horse battery staple");
    expect(opened?.plaintext).toBe("<p>秘密</p>");
    expect(await decryptWithPassword(payload, "wrong")).toBeNull();
  });

  test("any of several passwords opens it, and a remembered key opens other posts", async () => {
    const { salt, groupKeys } = await setup(["password-one-long", "password-two-long"]);
    const options = { group: "friends", salt, groupKeys, iterations: ITERATIONS };
    const a = await encrypt("A", options);
    const b = await encrypt("B", options);
    const opened = await decryptWithPassword(a, "password-two-long");
    expect(opened?.plaintext).toBe("A");
    if (!opened) throw new Error("unreachable");
    expect(await decryptWithKey(b, opened.groupKey)).toBe("B");
  });

  test("the salt depends on site and group", async () => {
    expect(await groupSalt("https://a.test", "g")).toBe(await groupSalt("https://a.test", "g"));
    expect(await groupSalt("https://a.test", "g")).not.toBe(await groupSalt("https://b.test", "g"));
    expect(await groupSalt("https://a.test", "g")).not.toBe(await groupSalt("https://a.test", "h"));
  });

  test("each encryption uses fresh randomness", async () => {
    const { salt, groupKeys } = await setup(["password-one-long"]);
    const options = { group: "g", salt, groupKeys, iterations: ITERATIONS };
    const one = await encrypt("same", options);
    const two = await encrypt("same", options);
    expect(one.iv).not.toBe(two.iv);
    expect(one.ciphertext).not.toBe(two.ciphertext);
  });

  test("payload guard and helpers", async () => {
    const { salt, groupKeys } = await setup(["password-one-long"]);
    const payload = await encrypt("x", { group: "g", salt, groupKeys, iterations: ITERATIONS });
    expect(isPayload(payload)).toBe(true);
    expect(isPayload({ v: 2 })).toBe(false);
    expect(isPayload(null)).toBe(false);
    expect(Array.from(fromBase64(toBase64(new Uint8Array([0, 255, 7]))))).toEqual([0, 255, 7]);
  });
});
