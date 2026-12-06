import { expect, test } from "bun:test";
import { describeBacklinks } from "./backlinks";

const link = (kind: "post" | "note", title: string) => ({ kind, id: title, title, date: "" });

test("the confirmation names what references the post", () => {
  expect(describeBacklinks([])).toBe("");
  expect(describeBacklinks([link("post", "甲"), link("note", "一条随记")])).toBe(
    "\n\n《甲》、随记“一条随记”引用了这篇文章，那里会显示为“文章不可用”。",
  );
  const many = ["a", "b", "c", "d", "e", "f"].map((t) => link("post", t));
  expect(describeBacklinks(many)).toContain("《e》 等 6 处引用了这篇文章");
});
