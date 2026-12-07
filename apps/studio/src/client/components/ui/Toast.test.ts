import { afterEach, describe, expect, test } from "bun:test";
import { getToasts, notify } from "./Toast";

afterEach(() => {
  notify.dismiss();
});

describe("notify", () => {
  test("pushes toasts with level-specific defaults and dismisses by id or all", () => {
    const infoId = notify.info("已恢复到线上版本");
    const warnId = notify.warn("草稿在其他标签页被修改");
    const errorId = notify.error("网络异常", { description: "请稍后重试" });
    const successId = notify.success("已发布");

    expect(getToasts().map((t) => [t.id, t.level, t.message])).toEqual([
      [infoId, "info", "已恢复到线上版本"],
      [warnId, "warn", "草稿在其他标签页被修改"],
      [errorId, "error", "网络异常"],
      [successId, "success", "已发布"],
    ]);
    expect(getToasts().find((t) => t.id === errorId)?.description).toBe("请稍后重试");

    notify.dismiss(warnId);
    expect(getToasts().map((t) => t.id)).toEqual([infoId, errorId, successId]);

    notify.dismiss();
    expect(getToasts()).toEqual([]);
  });

  test("deduplicates identical active toasts and caps the visible stack at four", () => {
    const first = notify.error("上传失败");
    const duplicate = notify.error("上传失败");
    expect(duplicate).toBe(first);
    expect(getToasts()).toHaveLength(1);

    notify.info("a");
    notify.info("b");
    notify.info("c");
    notify.info("d");
    expect(getToasts().map((t) => t.message)).toEqual(["a", "b", "c", "d"]);
  });
});
