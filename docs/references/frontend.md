# 前端速查

## Token

所有颜色、字号、宽度都来自 token。`packages/styles/theme.css` 定义 token 的名字，各应用提供取值：

- 阅读端：亮暗两套取值，固定写在 `@blog/document/themes`（最初从 Shiki 的 GitHub Light 和 One Dark Pro 主题里提取），内联在页面 `<head>` 里，挂在 `:root[data-theme="<id>"]` 上。
- studio：`apps/studio/src/client/styles/tokens.css`，亮暗两套，深色挂在 `.dark` 上。

| 类别 | 工具类 |
| --- | --- |
| 背景 | `bg-canvas` `bg-surface` `bg-surface-hover` `bg-surface-active` `bg-muted` `bg-overlay` |
| 边框 | `border-border-subtle` `border-border` `border-border-strong` |
| 文字 | `text-fg` `text-fg-muted` `text-fg-faint` |
| 强调 | `bg-accent` `text-accent` `text-on-accent` `hover:bg-accent-hover` |
| 色调 | `{gray,blue,green,yellow,orange,red,purple}-{soft,line,solid,text}` |
| 状态 | `{info,success,warning,danger}-{soft,line,text}`，外加 `danger-solid` |
| 字号 | `text-caption` `text-small` `text-body` `text-title` `text-heading` `text-display` `text-prose` `text-prose-sm` |
| 宽度 | `max-w-reading`（正文）、`max-w-page` |
| 控件高度 | `h-control` `h-control-sm` `size-control` `size-control-sm` |

在共享样式（`content.css`、`terminal.css`）和 Mermaid 颜色里，要用 `var(--tk-*)`，不要用 `var(--color-*)`。

## 字体

- 阅读端：英文、数字和代码用 JetBrains Mono（只加载拉丁字符），中文回退到系统无衬线字体。
- studio：Geist；预览区套用阅读端的字体和主题。

## 组件

- 阅读端：Astro 组件，不用 React；交互写成 `src/scripts/` 里的原生 TS。浮层用原生 `<dialog>`。
- studio：`components/ui/` 里有 `Button`、`IconButton`、`Input`、`Textarea`、`TagInput`（标签输入，提示已有标签）、`Badge`、`Popover`、`Menu`、`Select`、`Switch`、`SidePanel`、`ConfirmDialog`（命令式 `confirm`）和 `Toast`（命令式 `notify`），基于 Radix 和 Motion。

## 文案

- 阅读端的界面文字都要走 `t("key")`，`zh.ts` 和 `en.ts` 要同时加。
- studio 只有中文，直接写。

## 测试会检查的规则

| 规则 | 测试 |
| --- | --- |
| 不能写任意颜色值、任意字号，不能用 Tailwind 默认色板 | `test/conventions.test.ts` |
| CSS 里不能写字面颜色值（只有 studio 的 `tokens.css` 例外） | 同上 |
| 浮层只能在 studio 的 `components/ui/` 里实现 | 同上 |
| 包和应用之间的依赖方向；浏览器代码不能用 Node API、`process.env`，也不能引入渲染器的值 | `test/architecture.test.ts` |
| 中英文案的 key 和占位符一致，没有没用到的 key；`.astro` 模板里没有写死的文字 | `test/i18n.test.ts` |
| `content/` 下的所有文件都合法 | `test/content.test.ts` |
| 构建产物：每页的 SEO 标签齐全；加密文章的正文不出现在任何产物里；每页 JS 不超过 30 KB（gzip 后） | `test/build/site.check.ts` |
