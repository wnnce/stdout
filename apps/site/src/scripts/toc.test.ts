import { describe, expect, test } from "bun:test";
import { comfortScrollTop, readingPosition } from "./toc";

describe("readingPosition", () => {
  test("returns -1 before the first heading passes the reading line", () => {
    expect(readingPosition([120, 400, 800], 96)).toEqual({ index: -1, fraction: 0 });
  });

  test("interpolates progress between the current heading and the next one", () => {
    expect(readingPosition([0, 200, 500], 100)).toEqual({ index: 0, fraction: 0.5 });
    expect(readingPosition([-200, 50, 250], 100)).toEqual({ index: 1, fraction: 0.25 });
  });

  test("stays at fraction 0 on the last heading or empty headings", () => {
    expect(readingPosition([-500, -100, -10], 96)).toEqual({ index: 2, fraction: 0 });
    expect(readingPosition([], 96)).toEqual({ index: -1, fraction: 0 });
  });
});

describe("comfortScrollTop", () => {
  test("returns null when the container does not overflow or item is inside the middle 50%", () => {
    expect(comfortScrollTop(200, 28, 0, 400, 400)).toBeNull();
    expect(comfortScrollTop(160, 28, 0, 400, 1200)).toBeNull();
  });

  test("centers an item that moves past the bottom comfort edge into the upper-middle band", () => {
    // clientHeight=400 -> comfort bottom at 300; item at 340..368 leaves it -> target 340 - 140 = 200
    expect(comfortScrollTop(340, 28, 0, 400, 1200)).toBe(200);
  });

  test("centers an item above the top comfort edge and clamps to valid scroll bounds", () => {
    // scrollTop=500 -> comfort top at 600; item at 540 leaves it -> target 540 - 140 = 400
    expect(comfortScrollTop(540, 28, 500, 400, 1200)).toBe(400);
    // Clamped to 0 near top and maxScroll (800) near bottom
    expect(comfortScrollTop(40, 28, 300, 400, 1200)).toBe(0);
    expect(comfortScrollTop(1140, 28, 400, 400, 1200)).toBe(800);
  });
});
