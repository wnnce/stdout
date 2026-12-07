import { describe, expect, test } from "bun:test";
import { renderMermaid, sanitizeSvg } from "./mermaid";

describe("mermaid", () => {
  test("draws supported diagrams with token colors, nothing for other types", () => {
    const svg = renderMermaid("graph TD\n  A --> B");
    expect(svg).toStartWith("<svg");
    expect(svg).toContain("var(--tk-");
    expect(renderMermaid("gantt\n  title x")).toBeNull();
    expect(renderMermaid("  ")).toBeNull();
  });

  test("sanitizeSvg strips scripts and event handlers", () => {
    expect(
      sanitizeSvg(
        '<svg onload="x()"><script>alert(1)</script><a href="javascript:x">l</a><g onclick=y></g></svg>',
      ),
    ).toBe('<svg><a href="#">l</a><g></g></svg>');
    expect(sanitizeSvg("<div>no</div>")).toBeNull();
  });
});
