import { describe, expect, test } from "bun:test";
import { nextBackToTopState, scrollProgress } from "./scroll";

describe("scrollProgress", () => {
  test("clamps between 0 and 1 and handles non-scrollable documents", () => {
    expect(scrollProgress(0, 1000, 1000)).toBe(0);
    expect(scrollProgress(0, 800, 1000)).toBe(0);
    expect(scrollProgress(0, 2000, 1000)).toBe(0);
    expect(scrollProgress(500, 2000, 1000)).toBe(0.5);
    expect(scrollProgress(1500, 2000, 1000)).toBe(1);
    expect(scrollProgress(-20, 2000, 1000)).toBe(0);
  });
});

describe("nextBackToTopState", () => {
  test("stays hidden while scrolling down and reveals on upward scroll past threshold", () => {
    let s = { visible: false, lastY: 0, travel: 0 };
    s = nextBackToTopState(s, 600, 3000, 800);
    expect(s.visible).toBe(false);
    // Tiny upward jitter (10px) does not trigger reveal.
    s = nextBackToTopState(s, 590, 3000, 800);
    expect(s.visible).toBe(false);
    // Deliberate upward scroll (>= 24px total) reveals the button.
    s = nextBackToTopState(s, 570, 3000, 800);
    expect(s.visible).toBe(true);
    // Small downward nudge (20px) keeps it visible.
    s = nextBackToTopState(s, 590, 3000, 800);
    expect(s.visible).toBe(true);
    // Deliberate downward scroll (>= 48px) hides it again.
    s = nextBackToTopState(s, 630, 3000, 800);
    expect(s.visible).toBe(false);
  });

  test("reveals at the bottom of a long page and always hides near the top", () => {
    const atBottom = nextBackToTopState(
      { visible: false, lastY: 2100, travel: 100 },
      2180,
      3000,
      800,
    );
    expect(atBottom.visible).toBe(true);
    const nearTop = nextBackToTopState({ visible: true, lastY: 400, travel: 0 }, 200, 3000, 800);
    expect(nearTop.visible).toBe(false);
  });
});
