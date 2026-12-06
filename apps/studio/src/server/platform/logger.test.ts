import { describe, expect, test } from "bun:test";
import { type LogEntry, Logger } from "./logger";

describe("logger", () => {
  test("drops entries below its level and passes fields through", () => {
    const entries: LogEntry[] = [];
    const logger = new Logger({ level: "warn", sink: (entry) => entries.push(entry) });
    logger.info("ignored");
    logger.warn("content file skipped", { path: "content/posts/a.json" });
    expect(entries).toEqual([
      { level: "warn", message: "content file skipped", fields: { path: "content/posts/a.json" } },
    ]);
  });
});
