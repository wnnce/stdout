import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Theme names from `@blog/styles/theme.css`. tailwind-merge only knows Tailwind's default scales, so
 * without these `text-body` would count as a text color and drop `text-fg` (and the reverse).
 * `cn.test.ts` keeps these lists in sync with the stylesheet.
 */
export const FONT_SIZES = [
  "caption",
  "small",
  "body",
  "title",
  "heading",
  "display",
  "prose",
  "prose-sm",
];
export const SPACINGS = ["control", "control-sm"];
export const CONTAINERS = ["reading", "page"];

const twMerge = extendTailwindMerge({
  extend: { theme: { text: FONT_SIZES, spacing: SPACINGS, container: CONTAINERS } },
});

/** Joins class names; later Tailwind classes override conflicting earlier ones. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
