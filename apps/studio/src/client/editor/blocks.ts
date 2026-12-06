import type { ChainedCommands, Editor, Range } from "@tiptap/core";
import {
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  type LucideIcon,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Network,
  Pilcrow,
  Quote,
  Sigma,
  SquareFunction,
  Table,
} from "lucide-react";

/** A block type the slash menu can insert. */
export interface BlockCommand {
  key: string;
  title: string;
  /** Extra search terms (English, pinyin initials) besides the title. */
  keywords: string[];
  icon: LucideIcon;
  run: (chain: ChainedCommands) => ChainedCommands;
}

function askLatex(initial = ""): string | null {
  const value = window.prompt("输入 LaTeX 公式", initial);
  return value === null ? null : value.trim();
}

export const BLOCK_COMMANDS: BlockCommand[] = [
  {
    key: "paragraph",
    title: "正文",
    keywords: ["text", "paragraph", "zw"],
    icon: Pilcrow,
    run: (c) => c.setParagraph(),
  },
  {
    key: "h1",
    title: "一级标题",
    keywords: ["h1", "heading", "bt"],
    icon: Heading1,
    run: (c) => c.setHeading({ level: 1 }),
  },
  {
    key: "h2",
    title: "二级标题",
    keywords: ["h2", "heading", "bt"],
    icon: Heading2,
    run: (c) => c.setHeading({ level: 2 }),
  },
  {
    key: "h3",
    title: "三级标题",
    keywords: ["h3", "heading", "bt"],
    icon: Heading3,
    run: (c) => c.setHeading({ level: 3 }),
  },
  {
    key: "bullet",
    title: "无序列表",
    keywords: ["ul", "bullet", "list", "lb"],
    icon: List,
    run: (c) => c.toggleBulletList(),
  },
  {
    key: "ordered",
    title: "有序列表",
    keywords: ["ol", "ordered", "list", "lb"],
    icon: ListOrdered,
    run: (c) => c.toggleOrderedList(),
  },
  {
    key: "task",
    title: "任务列表",
    keywords: ["todo", "task", "check", "rw"],
    icon: ListChecks,
    run: (c) => c.toggleTaskList(),
  },
  {
    key: "quote",
    title: "引用",
    keywords: ["quote", "blockquote", "yy"],
    icon: Quote,
    run: (c) => c.toggleBlockquote(),
  },
  {
    key: "callout",
    title: "高亮块",
    keywords: ["callout", "note", "tip", "gl"],
    icon: Lightbulb,
    run: (c) => c.toggleCallout(),
  },
  {
    key: "code",
    title: "代码块",
    keywords: ["code", "dm"],
    icon: Code2,
    run: (c) => c.toggleCodeBlock(),
  },
  {
    key: "table",
    title: "表格",
    keywords: ["table", "bg"],
    icon: Table,
    run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
  },
  {
    key: "image",
    title: "图片",
    keywords: ["image", "picture", "img", "tp"],
    icon: ImageIcon,
    run: (c) => c.pickImage(),
  },
  {
    key: "divider",
    title: "分割线",
    keywords: ["hr", "divider", "line", "fgx"],
    icon: Minus,
    run: (c) => c.setHorizontalRule(),
  },
  {
    key: "mermaid",
    title: "Mermaid 图表",
    keywords: ["mermaid", "diagram", "chart", "flow", "tb", "lct"],
    icon: Network,
    run: (c) => c.insertMermaid(),
  },
  {
    key: "blockMath",
    title: "公式",
    keywords: ["math", "latex", "formula", "gs"],
    icon: SquareFunction,
    run: (c) => {
      const latex = askLatex();
      return latex ? c.insertBlockMath({ latex }) : c;
    },
  },
  {
    key: "inlineMath",
    title: "行内公式",
    keywords: ["inline", "math", "latex", "hngs"],
    icon: Sigma,
    run: (c) => {
      const latex = askLatex();
      return latex ? c.insertInlineMath({ latex }) : c;
    },
  },
];

export function filterBlockCommands(query: string): BlockCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return BLOCK_COMMANDS;
  return BLOCK_COMMANDS.filter(
    (item) => item.title.toLowerCase().includes(q) || item.keywords.some((k) => k.startsWith(q)),
  );
}

/** Replaces the slash query (`range`) with the chosen block. */
export function runBlockCommand(editor: Editor, range: Range, item: BlockCommand): void {
  item.run(editor.chain().focus().deleteRange(range)).run();
}

/** Block types a block can be turned into (block handle menu, bubble toolbar). */
export const TURN_INTO_KEYS = [
  "paragraph",
  "h1",
  "h2",
  "h3",
  "bullet",
  "ordered",
  "task",
  "quote",
  "callout",
  "code",
];

export const TURN_INTO = BLOCK_COMMANDS.filter((item) => TURN_INTO_KEYS.includes(item.key));

/** The key of the block type the selection is in, for showing a check mark. */
export function activeBlockKey(editor: Editor): string | null {
  if (editor.isActive("heading", { level: 1 })) return "h1";
  if (editor.isActive("heading", { level: 2 })) return "h2";
  if (editor.isActive("heading", { level: 3 })) return "h3";
  if (editor.isActive("taskList")) return "task";
  if (editor.isActive("bulletList")) return "bullet";
  if (editor.isActive("orderedList")) return "ordered";
  if (editor.isActive("codeBlock")) return "code";
  if (editor.isActive("callout")) return "callout";
  if (editor.isActive("blockquote")) return "quote";
  if (editor.isActive("paragraph")) return "paragraph";
  return null;
}
