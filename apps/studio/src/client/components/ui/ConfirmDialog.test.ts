import { afterEach, describe, expect, test } from "bun:test";
import { confirm, resetConfirms, respondConfirm } from "./ConfirmDialog";

afterEach(() => {
  resetConfirms();
});

describe("confirm", () => {
  test("queues concurrent confirmations in FIFO order and resolves each response", async () => {
    const first = confirm({ title: "删除文章？", tone: "danger" });
    const second = confirm({ title: "退出登录？" });

    respondConfirm(true);
    expect(await first).toBe(true);

    respondConfirm(false);
    expect(await second).toBe(false);
  });

  test("resetConfirms cancels any pending requests", async () => {
    const pending = confirm({ title: "放弃修改？" });
    resetConfirms();
    expect(await pending).toBe(false);
  });
});
