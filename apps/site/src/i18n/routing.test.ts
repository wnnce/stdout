import { describe, expect, test } from "bun:test";
import { translator } from "./messages";
import { basePath, eachLocale, localeFromParam, localePath } from "./routing";

describe("routing", () => {
  test("paths per locale", () => {
    expect(localePath("zh", "/posts/a")).toBe("/posts/a");
    expect(localePath("en", "/posts/a")).toBe("/en/posts/a");
    expect(localePath("en", "/")).toBe("/en");
    expect(basePath("/en/posts/a")).toBe("/posts/a");
    expect(basePath("/en")).toBe("/");
    expect(basePath("/english")).toBe("/english");
  });

  test("params", () => {
    expect(eachLocale().map((e) => e.params.locale)).toEqual([undefined, "en"]);
    expect(localeFromParam(undefined)).toBe("zh");
    expect(localeFromParam("en")).toBe("en");
    expect(() => localeFromParam("zh")).toThrow();
  });

  test("translate with placeholders", () => {
    expect(translator("zh")("post.readingTime", { minutes: 3 })).toBe("3 分钟读完");
    expect(translator("en")("heatmap.note.total", { created: 1, edited: 2 })).toBe(
      "Past 53 weeks · Notes added: 1, edits: 2",
    );
  });
});
