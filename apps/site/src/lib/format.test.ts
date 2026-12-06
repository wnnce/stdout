import { expect, test } from "bun:test";
import { formatDate, monthDay } from "./format";

test("dates are formatted per locale in the site's time zone", () => {
  // 2026-12-05T20:00Z is already the 6th in Shanghai.
  const date = "2026-12-05T20:00:00Z";
  expect(formatDate(date, "zh", "Asia/Shanghai")).toBe("2026年12月6日");
  expect(formatDate(date, "en", "Asia/Shanghai")).toBe("December 6, 2026");
  expect(formatDate(date, "en", "UTC", "month")).toBe("December 2026");
  expect(formatDate(date, "zh", "Asia/Shanghai", "time")).toBe("04:00");
  expect(monthDay(date, "Asia/Shanghai")).toBe("12-06");
});
