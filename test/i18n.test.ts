/**
 * Reader-facing text goes through `apps/site/src/i18n` (the studio is Chinese only and is not
 * checked). Locales must have the same keys and placeholders, every key must be used, and
 * `.astro` templates must not contain literal text or literal accessible names.
 */
import { describe, expect, test } from "bun:test";
import { parse } from "@astrojs/compiler-rs";
import { en } from "../apps/site/src/i18n/en";
import { MESSAGES } from "../apps/site/src/i18n/messages";
import { zh } from "../apps/site/src/i18n/zh";
import { read, sourceFiles } from "./source";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

/** Attributes whose values readers see or hear. */
const TEXT_ATTRIBUTES = new Set(["title", "aria-label", "placeholder", "alt", "label"]);
/** Elements whose text is code or data, not interface copy. */
const SKIP_ELEMENTS = new Set(["script", "style", "code", "kbd", "pre"]);
const LETTERS = /\p{L}/u;
/** Text with HTML entities (`&gt;`) removed, so their names do not count as words. */
const words = (text: string) => text.replace(/&#?\w+;/g, "");

type Node = Record<string, unknown>;

function elementName(node: Node): string {
  const opening = node.openingElement as Node | undefined;
  const name = opening?.name as Node | undefined;
  return typeof name?.name === "string" ? name.name : "";
}

/** Literal interface text in an Astro template (frontmatter is not inspected). */
export function hardcodedText(source: string): string[] {
  const { ast } = parse(source);
  const found: string[] = [];
  const visit = (value: unknown, skip: boolean) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, skip);
      return;
    }
    if (!value || typeof value !== "object") return;
    const node = value as Node;
    if (node.type === "AstroFrontmatter") return;
    let skipHere = skip;
    if (node.type === "JSXElement") {
      skipHere = skip || SKIP_ELEMENTS.has(elementName(node));
    }
    if (!skipHere && node.type === "JSXText" && LETTERS.test(words(String(node.value)))) {
      found.push(String(node.value).trim());
    }
    if (node.type === "JSXAttribute") {
      const name = (node.name as Node | undefined)?.name;
      const attrValue = node.value as Node | null;
      if (
        typeof name === "string" &&
        TEXT_ATTRIBUTES.has(name) &&
        attrValue?.type === "Literal" &&
        LETTERS.test(String(attrValue.value))
      ) {
        found.push(`${name}="${attrValue.value}"`);
      }
      return;
    }
    if (!skipHere && node.type === "JSXExpressionContainer") {
      const expression = node.expression as Node | undefined;
      if (expression?.type === "Literal" && typeof expression.value === "string") {
        if (LETTERS.test(expression.value)) found.push(expression.value);
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key !== "type") visit(child, skipHere);
    }
  };
  visit(ast, false);
  return found;
}

describe("i18n", () => {
  const zhKeys = flatten(zh as unknown as Tree);
  const enKeys = flatten(en as unknown as Tree);

  test("locales have the same keys and placeholders", () => {
    expect([...enKeys.keys()].sort()).toEqual([...zhKeys.keys()].sort());
    for (const [key, text] of zhKeys) {
      expect({ key, placeholders: placeholders(enKeys.get(key) ?? "") }).toEqual({
        key,
        placeholders: placeholders(text),
      });
    }
    expect(Object.keys(MESSAGES).sort()).toEqual(["en", "zh"]);
  });

  test("every key is used", async () => {
    let sources = "";
    for (const file of await sourceFiles("apps/site/src/**/*.{ts,astro}")) {
      if (file.includes("/i18n/")) continue;
      sources += await read(file);
    }
    const unused = [...zhKeys.keys()].filter((key) => !sources.includes(`"${key}"`));
    expect(unused).toEqual([]);
  });

  test("the scanner finds literal text", () => {
    expect(hardcodedText('<p class="x">Hello</p>')).toEqual(["Hello"]);
    expect(hardcodedText('<button aria-label="Close">{t("a")}</button>')).toEqual([
      'aria-label="Close"',
    ]);
    expect(hardcodedText("{items.map((i) => <li>Item</li>)}")).toEqual(["Item"]);
    expect(hardcodedText('<p>{"文本"}</p>')).toEqual(["文本"]);
    expect(hardcodedText('<p>&lt; {t("a")} &gt;</p>')).toEqual([]);
    expect(
      hardcodedText("---\nconst a = 'skip';\n---\n<code>const x</code><p>{a} 1 / 2</p>"),
    ).toEqual([]);
  });

  test("templates contain no literal text", async () => {
    const found: string[] = [];
    for (const file of await sourceFiles("apps/site/src/**/*.astro")) {
      for (const text of hardcodedText(await read(file))) found.push(`${file}: ${text}`);
    }
    expect(found).toEqual([]);
  });
});
