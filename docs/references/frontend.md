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
- studio：`components/ui/` 里有 `Button`、`IconButton`、`Input`、`Textarea`、`TagInput`（标签输入，提示已有标签）、`Badge`、`Popover`、`Menu`、`Select`、`Switch`、`SidePanel`、`Dialog`、`ConfirmDialog`（命令式 `confirm`）和 `Toast`（命令式 `notify`），基于 Radix 和 Motion。

## 编辑器的长文

编辑器的结构见 [studio 编辑器](../architecture/studio-editor.md)。下面这些约束都在 Chrome 里实测过（2000 个块的长文，CPU 4x 降速），改编辑器时要守住：

- **`content-visibility` 加在分块上，不加在块上。** 编辑器的顶层是分块（`.pm-chunk`，每组 4～32 块），离视口远的分块不排版、不绘制，但仍在 DOM 里，所以光标、选区、输入法和页内查找都照常工作。没显示过的分块按估计高度占位，显示过一次后记住真实高度（`auto`），所以长文的滚动条会随滚动伸缩。
- **分块会裁掉块画到外面的东西。** 分块左右各多出 1rem、上下 0.5rem 的内边距（再用负外边距抵消），图片缩放手柄、选中节点的外框都在这个范围内。新的节点视图不要画到块外超过这个距离；弹层用 `components/ui/` 的组件或 `ui/Floating.tsx`，它们渲染到 `body` 下。
- **块的间距写在分块里面。** 规则写成 `> :where(:not(:first-child))`，不要写 `> * + *`。后者让每次插入或删除块都重算全文的样式，每次回车多花约 40 ms。`:where()` 保持低优先级，标题自己的外边距仍然生效。分块之间的间距由 `.pm-chunk + .pm-chunk > :first-child` 补上；分块是独立的排版区域，块的外边距不会跨分块合并，所以分块边界上偶尔会多一点间距。
- **打字时不要触发 React 渲染。** 编辑器有焦点时，React 每次提交界面更新前都会从编辑器开头逐个节点数到光标，长文里要好几毫秒。所以：
  - 节点视图都是原生 DOM（`editor/nodes/`），不用 React；
  - 菜单用 `useEditorValue` 订阅，只在显示的值变化时渲染；
  - 编辑器的 `onChange` 只通知"有改动"，页面需要文档时再通过句柄读取：保存用 `json()`（按块缓存的 JSON 文本，只序列化改过的块），预览和提交用 `read()`；
  - 草稿用 `useAutosave` 保存（`lib/autosave.ts`）：保存状态不放在 React state 里，正常保存不渲染任何东西，只有保存失败才渲染，提示用通知。
- **节点视图里不留常驻的原生表单控件**（`select`、`input`、`textarea`）。DOM 一变，Chrome 会把页面上的表单控件都检查一遍，被跳过的分块因此要逐个排版。具体做法：代码块的语言、提示块的图标和颜色都用按钮加 `NodeMenus` 弹出；图片说明平时是普通元素，点击后才换成输入框；任务勾选是 `role="checkbox"` 的元素。
- **不要在编辑器里挂一堆 Radix 菜单。** 每个挂载着的 Radix 下拉菜单都会监听整页的按键，所以菜单只在打开时挂载。
- **`#root` 不能是 `body` 的第一个子元素。** Radix 的菜单、弹层和对话框打开时，会在 `body` 开头插入焦点守卫，关闭时再移除。`#root` 每次在"是第一个子元素"和"不是"之间切换，Chrome 都会重算它里面全部的样式，长文在 4x 降速下开、关各要 40～60 ms。所以 `index.html` 在 `#root` 前面固定放了一个隐藏的 `<span>`，不要删掉。
- **文章页的下拉菜单用 `modal={false}`。** 模态菜单打开时给 `body` 设置 `pointer-events: none`。这是继承属性，设置和恢复各会重算一次整页样式，长文在 4x 降速下各要约 50 ms。
- **编辑器里的 KaTeX 只输出 HTML**（`output: "html"`，和阅读端一致）。页面上只要出现 MathML，Chrome 就会加载自带的 MathML 样式表，里面有一条 `mprescripts ~ :nth-child(2n+1)`，效果和上面的 `* + *` 一样。
- **不要读取屏幕外分块里元素的位置。** 对被跳过分块里的元素调用 `getBoundingClientRect()`，浏览器会当场把整个分块排版一遍。大纲判断阅读位置时，屏幕外的标题用它所在分块的位置代替（`pages/post/Outline.tsx` 的 `headingTops`）。
- **占位提示只出现在顶层的空段落里。** 提示文字很长，放在窄的表格单元格里会溢出到相邻单元格，挡住它们的点击，导致无法拖选单元格。
- **按坐标跳转要考虑估计高度：** 大纲跳到远处的标题时，滚动结束后会再量一次、补滚到位（`scrollToHeading`）。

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
