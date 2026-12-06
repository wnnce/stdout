import { expect, test } from "bun:test";
import { applyPatch } from "./patch";

test("patched fields replace, undefined ones are removed", () => {
  const link: { name: string; avatar?: string } = { name: "A", avatar: "https://a.test/a.png" };
  expect(applyPatch(link, { name: "B" })).toEqual({ name: "B", avatar: "https://a.test/a.png" });
  expect(applyPatch(link, { avatar: undefined })).toEqual({ name: "A" });
  expect(link).toEqual({ name: "A", avatar: "https://a.test/a.png" });
});
