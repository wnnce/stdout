import { describe, expect, test } from "bun:test";
import { createLimiter } from "./limit";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets queued promise callbacks run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createLimiter", () => {
  test("runs at most the given number of tasks, starting them in order", async () => {
    const limit = createLimiter(2);
    const gates = [deferred(), deferred(), deferred(), deferred()];
    const started: number[] = [];
    const runs = gates.map((gate, i) =>
      limit(async () => {
        started.push(i);
        await gate.promise;
        return i;
      }),
    );
    await settle();
    expect(started).toEqual([0, 1]);
    gates[1]?.resolve();
    await settle();
    expect(started).toEqual([0, 1, 2]);
    gates[0]?.resolve();
    gates[2]?.resolve();
    gates[3]?.resolve();
    expect(await Promise.all(runs)).toEqual([0, 1, 2, 3]);
  });

  test("a failed task frees its slot", async () => {
    const limit = createLimiter(1);
    const gate = deferred();
    const first = limit(async () => {
      await gate.promise;
    });
    const second = limit(async () => "second");
    gate.reject(new Error("broken"));
    await expect(first).rejects.toThrow("broken");
    expect(await second).toBe("second");
  });
});
