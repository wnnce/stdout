import { describe, expect, test } from "bun:test";
import { parseFooterLinks } from "./footer";

describe("parseFooterLinks", () => {
  test("returns plain text when there are no links", () => {
    expect(parseFooterLinks("Built with love")).toEqual([
      { type: "text", text: "Built with love" },
    ]);
    expect(parseFooterLinks("")).toEqual([]);
  });

  test("extracts multiple http(s) inline links while keeping surrounding text", () => {
    expect(
      parseFooterLinks("Powered by [Astro](https://astro.build) · Hosted on [CF](http://cf.test)"),
    ).toEqual([
      { type: "text", text: "Powered by " },
      { type: "link", label: "Astro", href: "https://astro.build" },
      { type: "text", text: " · Hosted on " },
      { type: "link", label: "CF", href: "http://cf.test" },
    ]);
  });

  test("leaves non-http URLs as plain text", () => {
    expect(parseFooterLinks("Click [here](javascript:alert(1))")).toEqual([
      { type: "text", text: "Click [here](javascript:alert(1))" },
    ]);
  });
});
