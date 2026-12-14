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

## 编辑器的长文

studio 编辑器的顶层块带 `content-visibility: auto`（`packages/styles/content.css`）：离视口远的块不排版、不绘制，但仍在 DOM 里，所以光标、选区、输入法和页内查找都照常工作。

- 没显示过的块按估计高度占位（普通块 `3em`，代码块和表格 `12em`），显示过一次后记住真实高度（`auto`）。所以长文的滚动条会随滚动伸缩。
- **块画到自己边框外的东西会被裁掉。** 现在排除在外的有：图片（缩放手柄伸出图片框）、Mermaid、被选中的节点（外框有 `outline-offset`）和 gapcursor。新的节点视图如果有东西伸出块外（负偏移、外框、不走 Portal 的弹层），要加进排除列表。弹层用 `components/ui/` 的 `Popover`，它渲染到 `body` 下，不受影响。
- **打字时不要触发 React 渲染。** 编辑器有焦点时，React 每次提交界面更新前都会记下光标位置，记法是从编辑器开头逐个节点数到光标，长文里这一步就要好几毫秒。所以编辑器的 `onChange` 只给一个读取函数，不直接给文档。文章页和关于页用 `useDraft` 的 `touch` 记下改动，保存或打开预览时才读文档，打字期间只在"已保存 → 未保存"那一下渲染一次。大纲也是等打字停顿 300 ms 后才更新；滚动时读的是缓存好的标题元素，标题对应的元素只在文档变化后重新找（`nodeDOM` 每次都从文档开头数块，四百个标题就是几十万次循环）。
- **长文里插入、删除块的代价**，下面三条在 Chrome 里实测过（2000 个块的长文，CPU 4x 降速）：
  - 间距规则写成 `> :where(:not(:first-child))`，不要写 `> * + *`。后者让每次插入或删除块都重算全文约 6000 个元素的样式，每次回车多花约 40 ms。`:where()` 保持原来的优先级，标题自己的外边距仍然生效。
  - 节点视图里不要放原生表单控件（`select`、`input`、`textarea`）。DOM 一变，Chrome 会把页面上的表单控件都检查一遍，被 `content-visibility` 跳过的块因此要逐个排版。每个代码块原来都有一个 `<select>`，一百多个代码块时，新建一个代码块要卡 0.1～0.5 秒。代码块的语言选择现在是一个按钮，点开时才挂载 `Menu`：每个挂载着的 Radix 菜单都会监听页面上的所有按键，一百多个代码块时每次按键要多跑一百多个监听。图片说明和 Mermaid 源码的输入框不受影响，因为这两种块本来就没加 `content-visibility`。
  - 编辑器里的 KaTeX 只输出 HTML（`output: "html"`，和阅读端一致）。页面上只要出现 MathML，Chrome 就会加载自带的 MathML 样式表，里面有一条 `mprescripts ~ :nth-child(2n+1)`，效果和上面的 `* + *` 一样。
- 按坐标跳转要考虑估计高度：大纲跳到远处的标题时，滚动结束后会再量一次、补滚到位（`pages/post/Outline.tsx` 的 `scrollToHeading`）。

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
