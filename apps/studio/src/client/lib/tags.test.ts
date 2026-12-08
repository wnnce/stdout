import { describe, expect, test } from "bun:test";
import { MAX_TAG_LENGTH, MAX_TAGS } from "@blog/content/tags";
import { addTag, tagChoices } from "./tags";

const inUse = [
  { name: "TypeScript", posts: 5 },
  { name: "Rust", posts: 3 },
  { name: "前端", posts: 2 },
];
const full = Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`);

describe("addTag", () => {
  test("adds a trimmed tag once, by slug, up to the limits", () => {
    expect(addTag([], "  Rust  ")).toEqual(["Rust"]);
    expect(addTag(["Go"], "前端 工程")).toEqual(["Go", "前端 工程"]);
    expect(addTag(["Go"], "go")).toBeNull();
    expect(addTag(["Go"], "!!!")).toBeNull();
    expect(addTag(full, "more")).toBeNull();
    expect(addTag([], "x".repeat(MAX_TAG_LENGTH + 5))).toEqual(["x".repeat(MAX_TAG_LENGTH)]);
  });
});

describe("tagChoices", () => {
  test("with nothing typed, every tag in use that is not chosen", () => {
    expect(tagChoices(["Rust"], inUse, "")).toEqual([
      { kind: "existing", name: "TypeScript", posts: 5 },
      { kind: "existing", name: "前端", posts: 2 },
    ]);
  });

  test("a tag in use is offered instead of creating it again, in any case", () => {
    expect(tagChoices([], inUse, "rust")).toEqual([{ kind: "existing", name: "Rust", posts: 3 }]);
    expect(tagChoices(["Rust"], inUse, "rust")).toEqual([]);
  });

  test("a new name is offered for creation after the matches", () => {
    expect(tagChoices([], inUse, "Type")).toEqual([
      { kind: "existing", name: "TypeScript", posts: 5 },
      { kind: "create", name: "Type" },
    ]);
    expect(tagChoices([], inUse, "!!!")).toEqual([]);
  });

  test("nothing once the post has as many tags as it may", () => {
    expect(tagChoices(full, inUse, "new")).toEqual([]);
  });
});
