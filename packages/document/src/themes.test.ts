import { describe, expect, test } from "bun:test";
import { DARK_THEME, LIGHT_THEME, themeCss } from "./themes";

describe("themes", () => {
  test("the light and the dark theme define the same tokens", () => {
    expect(LIGHT_THEME.type).toBe("light");
    expect(DARK_THEME.type).toBe("dark");
    expect(Object.keys(DARK_THEME.tokens).sort()).toEqual(Object.keys(LIGHT_THEME.tokens).sort());
  });

  test("css sets each theme's tokens under its data-theme, in the given scope", () => {
    const css = themeCss();
    expect(css).toContain(`:root[data-theme="${LIGHT_THEME.id}"]{--tk-canvas:`);
    expect(css).toContain("color-scheme:dark;");
    expect(themeCss(".preview")).toContain(`.preview[data-theme="${DARK_THEME.id}"]{`);
  });
});
