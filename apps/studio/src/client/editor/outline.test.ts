import { describe, expect, test } from "bun:test";
import { Schema } from "prosemirror-model";
import { collectHeadings, readingPosition, sameOutline } from "./outline";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    heading: { group: "block", content: "text*", attrs: { level: { default: 2 } } },
    callout: { group: "block", content: "block+" },
    text: {},
  },
});

const heading = (level: number, text: string) =>
  schema.node("heading", { level }, text ? schema.text(text) : undefined);
const paragraph = (text: string) => schema.node("paragraph", null, schema.text(text));

describe("outline", () => {
  test("collects every non-empty heading in order, nested ones included", () => {
    const doc = schema.node("doc", null, [
      heading(1, "Intro"),
      paragraph("text"),
      heading(2, "  "),
      schema.node("callout", null, [heading(3, "Inside")]),
      heading(2, "Last"),
    ]);
    const headings = collectHeadings(doc);
    expect(headings.map(({ level, text }) => [level, text])).toEqual([
      [1, "Intro"],
      [3, "Inside"],
      [2, "Last"],
    ]);
    for (const { pos, text } of headings) expect(doc.nodeAt(pos)?.textContent.trim()).toBe(text);
  });

  test("outlines are the same when levels and texts are, wherever the headings moved", () => {
    expect(sameOutline([{ level: 2, text: "a" }], [{ level: 2, text: "a" }])).toBe(true);
    expect(sameOutline([{ level: 2, text: "a" }], [{ level: 3, text: "a" }])).toBe(false);
    expect(sameOutline([{ level: 2, text: "a" }], [])).toBe(false);
  });

  test("the reading position moves smoothly from one heading to the next", () => {
    const tops = [100, 300, 700];
    expect(readingPosition(tops, 50)).toEqual({ index: -1, fraction: 0 });
    expect(readingPosition(tops, 100)).toEqual({ index: 0, fraction: 0 });
    expect(readingPosition(tops, 200)).toEqual({ index: 0, fraction: 0.5 });
    expect(readingPosition(tops, 600)).toEqual({ index: 1, fraction: 0.75 });
    // Past the last heading there is nowhere further to go.
    expect(readingPosition(tops, 900)).toEqual({ index: 2, fraction: 0 });
    expect(readingPosition([], 900)).toEqual({ index: -1, fraction: 0 });
  });
});
