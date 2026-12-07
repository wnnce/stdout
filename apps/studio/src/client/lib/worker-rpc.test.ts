import { describe, expect, test } from "bun:test";
import { callWorker, type WorkerLike } from "./worker-rpc";

/** A worker that doubles numbers, refuses negative ones, and crashes on NaN. */
class FakeWorker implements WorkerLike {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;

  postMessage(message: unknown): void {
    const { id, request } = message as { id: number; request: number };
    setTimeout(() => {
      if (Number.isNaN(request)) {
        this.onerror?.(new ErrorEvent("error"));
      } else {
        const data = request < 0 ? { id, error: "negative" } : { id, result: request * 2 };
        this.onmessage?.(new MessageEvent("message", { data }));
      }
    }, 0);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe("callWorker", () => {
  test("answers each request, failures included, from one worker", async () => {
    const started: FakeWorker[] = [];
    const double = callWorker<number, number>(() => {
      const worker = new FakeWorker();
      started.push(worker);
      return worker;
    }, "crashed");
    expect(await Promise.all([double(1), double(2)])).toEqual([2, 4]);
    await expect(double(-1)).rejects.toThrow("negative");
    expect(started).toHaveLength(1);
  });

  test("a crash fails the waiting request, and the next one starts a new worker", async () => {
    const started: FakeWorker[] = [];
    const double = callWorker<number, number>(() => {
      const worker = new FakeWorker();
      started.push(worker);
      return worker;
    }, "crashed");
    await expect(double(Number.NaN)).rejects.toThrow("crashed");
    expect(started[0]?.terminated).toBe(true);
    expect(await double(3)).toBe(6);
    expect(started).toHaveLength(2);
  });
});
