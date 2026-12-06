import { expect, test } from "bun:test";
import { nextChoice } from "./theme";

test("the toggle cycles auto → light → dark → auto", () => {
  expect(nextChoice("auto")).toBe("light");
  expect(nextChoice("light")).toBe("dark");
  expect(nextChoice("dark")).toBe("auto");
  expect(nextChoice(undefined)).toBe("auto");
  expect(nextChoice("sepia")).toBe("auto");
});
