/** The blocks the slash menu inserts and the "turn into" menus convert to. */
import {
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  Minus,
  Network,
  Pilcrow,
  Quote,
  Sigma,
  SquareFunction,
  Table,
} from "lucide-react";
import type { Command, EditorState } from "prosemirror-state";
import {
  ancestor,
  insertBlockMath,
  insertInlineMath,
  insertMermaid,
  insertRule,
  insertTable,
  toggleBlockquote,
  toggleBulletList,
  toggleCallout,
  toggleCodeBlock,
  toggleOrderedList,
  toggleTaskList,
  toHeading,
  toParagraph,
} from "./commands";
import type { EditorController } from "./controller";
import { pickImages } from "./plugins/upload";
import { nodeTypes } from "./schema";

export interface BlockCommand {
  readonly key: string;
  readonly title: string;
  /** Extra search terms (English, pinyin initials) besides the title. */
  readonly keywords: readonly string[];
  readonly icon: LucideIcon;
  readonly command: (controller: EditorController) => Command;
}

function askLatex(): string | null {
  const value = window.prompt("输入 LaTeX 公式", "");
  return value === null ? null : value.trim() || null;
}

const withLatex =
  (insert: (latex: string) => Command): BlockCommand["command"] =>
  () =>
  (state, dispatch, view) => {
    const latex = askLatex();
    return latex ? insert(latex)(state, dispatch, view) : false;
  };

export const BLOCK_COMMANDS: readonly BlockCommand[] = [
  {
    key: "paragraph",
    title: "正文",
    keywords: ["text", "paragraph", "zw"],
    icon: Pilcrow,
    command: () => toParagraph,
  },
  {
    key: "h1",
    title: "一级标题",
    keywords: ["h1", "heading", "bt"],
    icon: Heading1,
    command: () => toHeading(1),
  },
  {
    key: "h2",
    title: "二级标题",
    keywords: ["h2", "heading", "bt"],
    icon: Heading2,
    command: () => toHeading(2),
  },
  {
    key: "h3",
    title: "三级标题",
    keywords: ["h3", "heading", "bt"],
    icon: Heading3,
    command: () => toHeading(3),
  },
  {
    key: "bullet",
    title: "无序列表",
    keywords: ["ul", "bullet", "list", "lb"],
    icon: List,
    command: () => toggleBulletList,
  },
  {
    key: "ordered",
    title: "有序列表",
    keywords: ["ol", "ordered", "list", "lb"],
    icon: ListOrdered,
    command: () => toggleOrderedList,
  },
  {
    key: "task",
    title: "任务列表",
    keywords: ["todo", "task", "check", "rw"],
    icon: ListChecks,
    command: () => toggleTaskList,
  },
  {
    key: "quote",
    title: "引用",
    keywords: ["quote", "blockquote", "yy"],
    icon: Quote,
    command: () => toggleBlockquote,
  },
  {
    key: "callout",
    title: "高亮块",
    keywords: ["callout", "note", "tip", "gl"],
    icon: Lightbulb,
    command: () => toggleCallout,
  },
  {
    key: "code",
    title: "代码块",
    keywords: ["code", "dm"],
    icon: Code2,
    command: () => toggleCodeBlock,
  },
  {
    key: "table",
    title: "表格",
    keywords: ["table", "bg"],
    icon: Table,
    command: () => insertTable,
  },
  {
    key: "image",
    title: "图片",
    keywords: ["image", "picture", "img", "tp"],
    icon: ImageIcon,
    command: (controller) => (_state, _dispatch, view) => {
      if (view) pickImages(view, controller);
      return Boolean(view);
    },
  },
  {
    key: "divider",
    title: "分割线",
    keywords: ["hr", "divider", "line", "fgx"],
    icon: Minus,
    command: () => insertRule,
  },
  {
    key: "mermaid",
    title: "Mermaid 图表",
    keywords: ["mermaid", "diagram", "chart", "flow", "tb", "lct"],
    icon: Network,
    command: () => insertMermaid,
  },
  {
    key: "blockMath",
    title: "公式",
    keywords: ["math", "latex", "formula", "gs"],
    icon: SquareFunction,
    command: withLatex(insertBlockMath),
  },
  {
    key: "inlineMath",
    title: "行内公式",
    keywords: ["inline", "math", "latex", "hngs"],
    icon: Sigma,
    command: withLatex(insertInlineMath),
  },
];

export function filterBlockCommands(query: string): readonly BlockCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return BLOCK_COMMANDS;
  return BLOCK_COMMANDS.filter(
    (item) => item.title.toLowerCase().includes(q) || item.keywords.some((k) => k.startsWith(q)),
  );
}

const TURN_INTO_KEYS = [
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

/** Block types a block can be turned into (block handle menu, bubble toolbar). */
export const TURN_INTO = BLOCK_COMMANDS.filter((item) => TURN_INTO_KEYS.includes(item.key));

/** The key of the block type the selection is in, for the toolbar's label and check mark. */
export function activeBlockKey(state: EditorState): string {
  const { $from } = state.selection;
  const parent = $from.parent;
  if (parent.type === nodeTypes.heading) return `h${parent.attrs.level}`;
  if (parent.type === nodeTypes.codeBlock) return "code";
  const wrapper = ancestor($from, [
    nodeTypes.taskList,
    nodeTypes.bulletList,
    nodeTypes.orderedList,
    nodeTypes.callout,
    nodeTypes.blockquote,
  ]);
  switch (wrapper?.node.type) {
    case nodeTypes.taskList:
      return "task";
    case nodeTypes.bulletList:
      return "bullet";
    case nodeTypes.orderedList:
      return "ordered";
    case nodeTypes.callout:
      return "callout";
    case nodeTypes.blockquote:
      return "quote";
    default:
      return "paragraph";
  }
}
