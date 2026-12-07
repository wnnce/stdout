/** Runs a task when a slot is free; tasks start in the order they were handed over. */
export type Limiter = <T>(task: () => Promise<T>) => Promise<T>;

/** At most `concurrency` tasks run at once; a failed task frees its slot like any other. */
export function createLimiter(concurrency: number): Limiter {
  let active = 0;
  const waiting: (() => void)[] = [];

  async function acquire(): Promise<void> {
    if (active < concurrency) {
      active++;
      return;
    }
    // The slot is handed over by `release`, so `active` stays the same.
    await new Promise<void>((resolve) => waiting.push(resolve));
  }

  function release(): void {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }

  return async (task) => {
    await acquire();
    try {
      return await task();
    } finally {
      release();
    }
  };
}
