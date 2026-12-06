import { describe, expect, test } from "bun:test";
import { newId } from "./id";

describe("newId", () => {
  test("has the requested length and only lowercase base-36 characters", () => {
    expect(newId()).toMatch(/^[0-9a-z]{12}$/);
    expect(newId(20)).toMatch(/^[0-9a-z]{20}$/);
  });

  test("does not repeat", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(ids.size).toBe(1000);
  });
});
