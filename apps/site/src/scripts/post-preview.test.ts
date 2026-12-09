import { describe, expect, test } from "bun:test";
import { placeSummaryBubble } from "./post-preview";

describe("placeSummaryBubble", () => {
  const base = {
    anchorLeft: 120,
    bubbleWidth: 320,
    bubbleHeight: 60,
    headerBottom: 64,
    viewportWidth: 960,
    viewportHeight: 800,
  };

  test("defaults to above the title when there is enough room below the sticky header", () => {
    const layout = placeSummaryBubble({ ...base, anchorTop: 320, anchorBottom: 344 });
    expect(layout.placement).toBe("top");
    expect(layout.top).toBe(250); // 320 - 10 - 60
    expect(layout.left).toBe(120);
    expect(layout.arrowLeft).toBe(24);
  });

  test("flips below the title when the sticky header leaves too little space above", () => {
    const layout = placeSummaryBubble({ ...base, anchorTop: 100, anchorBottom: 124 });
    expect(layout.placement).toBe("bottom");
    expect(layout.top).toBe(134); // 124 + 10
  });

  test("stays above the title near the bottom of the viewport", () => {
    const layout = placeSummaryBubble({ ...base, anchorTop: 740, anchorBottom: 764 });
    expect(layout.placement).toBe("top");
    expect(layout.top).toBe(670);
  });

  test("picks the roomier side when both above and below are tighter than the bubble", () => {
    const tighterAbove = placeSummaryBubble({
      ...base,
      bubbleHeight: 120,
      viewportHeight: 260,
      anchorTop: 110,
      anchorBottom: 134,
    });
    expect(tighterAbove.placement).toBe("bottom");

    const tighterBelow = placeSummaryBubble({
      ...base,
      bubbleHeight: 120,
      viewportHeight: 260,
      anchorTop: 170,
      anchorBottom: 194,
    });
    expect(tighterBelow.placement).toBe("top");
  });

  test("clamps horizontally within the viewport and keeps the arrow aligned with the title", () => {
    const layout = placeSummaryBubble({
      ...base,
      anchorTop: 320,
      anchorBottom: 344,
      anchorLeft: 400,
      viewportWidth: 500,
    });
    expect(layout.left).toBe(168); // 500 - 12 - 320
    expect(layout.arrowLeft).toBe(256); // 400 + 24 - 168
  });
});
