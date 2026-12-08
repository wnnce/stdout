import { describe, expect, test } from "bun:test";
import { type DiagramRenderers, diagramAttrs } from "./diagram";

function renderers(
  draws: boolean,
  official: "ok" | "fails",
): DiagramRenderers & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    draw: async (code) => {
      calls.push(`draw ${code}`);
      return draws ? "<svg/>" : null;
    },
    official: async (code) => {
      calls.push(`official ${code}`);
      if (official === "fails") throw new Error("Parse error on line 2");
      return { light: "<svg>L</svg>", dark: "<svg>D</svg>" };
    },
  };
}

describe("diagramAttrs", () => {
  test("a diagram the site draws stores no SVGs, and official Mermaid is not loaded", async () => {
    const r = renderers(true, "ok");
    expect(await diagramAttrs("graph TD", r)).toEqual({
      attrs: { code: "graph TD", svgLight: null, svgDark: null },
      error: null,
    });
    expect(r.calls).toEqual(["draw graph TD"]);
  });

  test("other types keep official Mermaid's SVGs as the fallback", async () => {
    expect(await diagramAttrs("gantt", renderers(false, "ok"))).toEqual({
      attrs: { code: "gantt", svgLight: "<svg>L</svg>", svgDark: "<svg>D</svg>" },
      error: null,
    });
  });

  test("when neither can draw it, no SVGs and the reason", async () => {
    expect(await diagramAttrs("graph ??", renderers(false, "fails"))).toEqual({
      attrs: { code: "graph ??", svgLight: null, svgDark: null },
      error: "Parse error on line 2",
    });
  });

  test("blank code skips rendering and reports no error", async () => {
    const r = renderers(false, "fails");
    expect(await diagramAttrs("   \n", r)).toEqual({
      attrs: { code: "   \n", svgLight: null, svgDark: null },
      error: null,
    });
    expect(r.calls).toEqual([]);
  });
});
