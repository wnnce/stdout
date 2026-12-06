import { expect, test } from "bun:test";
import { LruCache } from "./cache";

test("the cache computes once per key and drops the least recently used", () => {
  const cache = new LruCache<string>(2);
  let computed = 0;
  const get = (key: string) =>
    cache.get(key, () => {
      computed++;
      return key.toUpperCase();
    });
  expect(get("a")).toBe("A");
  expect(get("a")).toBe("A");
  expect(computed).toBe(1);
  get("b");
  get("a"); // "b" is now the least recently used
  get("c");
  expect(cache.size).toBe(2);
  get("a");
  expect(computed).toBe(3);
  get("b");
  expect(computed).toBe(4);
});
