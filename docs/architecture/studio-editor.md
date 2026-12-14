# studio 编辑器

| 字段 | 值 |
| --- | --- |
| **状态** | `Stable` |
| **对应源码** | `apps/studio/src/client/editor/`, `apps/studio/src/client/lib/mermaid-worker.ts` |
| **最后更新** | `2026-12-14`（`Base Commit: 6eed635`） |
| **相关文档** | [Design 08](../designs/08-editor-rewrite/README.md) · [前端约定](../references/frontend.md#编辑器的长文) |

> 文章、关于页、动态共用的富文本编辑器，直接基于 ProseMirror。文档在编辑器里按块分组（chunk），浏览器每次只处理屏幕附近的几十个块；节点视图都是原生 DOM，React 只负责编辑器外面的菜单和手柄。存储格式是 ProseMirror JSON，和阅读端渲染器共用。

## 1. 职责与边界

- **负责**：
  - 编辑文档，包括节点视图、输入规则、快捷键、粘贴和拖放；
  - 图片上传时的占位；
  - 编辑器里的菜单和手柄：斜杠菜单、`[[` 引用、气泡工具栏、块手柄、表格手柄、代码语言和提示块的选择；
  - Mermaid 在编辑器里的绘制。
- **不负责**：
  - 草稿的保存时机：页面用 `useAutosave` 决定（规则见 `lib/autosave.ts`），编辑器只通知"有改动"。
  - 渲染给读者的 HTML：由 `packages/document/render.ts` 负责。
  - 大纲：由页面实现，通过 `EditorHandle` 读取标题。
- **依赖方向**：编辑器依赖 `prosemirror-*`、`@blog/document`（常量、缩略图哈希、Mermaid 渲染）和 `lib/`（上传、引用缓存、Mermaid worker）。页面只通过 `DocEditor` 和 `EditorHandle` 使用它。

## 2. 核心概念与状态

| 概念 | 说明 | 存储位置 | 维护方 |
| --- | --- | --- | --- |
| 模式 | 节点和标记的名字、属性即存储格式；另有编辑器内部的 `chunk` 节点 | `editor/schema.ts` | — |
| 分块 | `doc > chunk+ > block+`。载入时每 16 块一组；插件把每组保持在 4～32 块之间 | `EditorState` | `editor/chunks.ts` |
| 控制器 | 视图、变化通知、节点视图请求的菜单；菜单通过 `useEditorValue` 订阅 | 内存 | `editor/controller.ts` |
| 建议 | 光标前的 `/` 或 `[[` 及查询词，Escape 后在光标离开前不再出现 | 插件状态 | `plugins/suggestion.ts` |
| 上传占位 | 正在上传的图片，以挂件装饰的形式显示 | 插件状态 | `plugins/upload.ts` |
| 代码高亮 | 打字停顿后分词，结果作为装饰；只重算被改动的代码块 | 插件状态和缓存 | `plugins/code-highlight.ts` |

## 3. 运行流程

```mermaid
flowchart LR
  A["页面传入 Doc"] --> B["fromDoc：分组"] --> C["EditorView"]
  C -- 每次修改 --> D["onChange(handle)"]
  D -- 保存时 --> E["json()：按块缓存的 JSON 文本"]
  D -- 预览时 --> E2["read()：toDoc 拆开分组"]
  C -- 状态变化 --> F["controller.notify()"] --> G["React 菜单（值变了才渲染）"]
```

### 3.1 主流程

1. `DocEditor` 只在挂载时读一次 `initialContent`，用 `fromDoc` 分组后创建视图（`setup.ts`）。
2. 每次修改都调用 `onChange(handle)`，页面只记下"有改动"。保存时调用 `handle.json()`：它按顶层块缓存每块的 JSON 文本（`serialize.ts`，ProseMirror 的节点不可变，没改动的块在新旧文档之间是同一个对象），所以只序列化改过的块。预览和提交随记时才调用 `read()`，用 `toDoc` 拆掉分组、得到存储格式的对象。
3. 每个事务之后调用 `controller.notify()`。菜单组件用 `useEditorValue` 从状态里取自己要显示的值，值没变就不渲染。所以打字时 React 不渲染，也就不会触发 React 提交前那次"遍历整个编辑器记下光标"。
4. 节点视图（`nodes/`）是原生 DOM。需要菜单时调用 `controller.openNodeMenu`，由 `ui/NodeMenus.tsx` 显示。

### 3.2 关键分支

- **分块边界**：在一个分块的第一个块开头按退格、在最后一个块末尾按 Delete 时，先合并两个分块，再照常合并段落，算一步撤销。复制时剥掉分块外壳；分块没有 `parseDOM`，粘贴的外部 HTML 不会生成分块。
- **列表后的退格**：在列表、任务列表、引用或提示块后面的段落开头按退格，把段落的文字接到上一行末尾；空段落直接删掉。ProseMirror 自带的 `joinBackward` 会把段落包成新的列表项，序号又回来了，所以这条规则排在它前面（`keymap.ts` 的 `joinBack`）。
- **表格**：
  - 基础能力来自 prosemirror-tables：单元格选区、合并拆分、Tab 跳转。
  - Enter 跳到下一行的同一列，在最后一行时先新增一行；Shift+Enter 是单元格里的换行（`enterInCell`）。
  - 列宽由 `table/resize.ts` 调整，代替 prosemirror-tables 的 `columnResizing`：悬停在列边框上时，整张表高度上显示一条竖线；拖动时表格不会超出正文宽度，靠近边缘时吸附过去；碰到边缘后由右边一列让出宽度。表格已经铺满正文时，拖中间的边框只在左右两列之间分配宽度，表格总宽不变。松开后保存每一列的宽度，表格的宽度就是各列之和，阅读端也一样。
  - `table/commands.ts` 提供按序号插入或删除行列、移动行列（有合并单元格时拒绝）、整列对齐。
  - `ui/TableControls.tsx` 是手柄：悬停单元格时显示行列手柄和"+"；点击打开菜单，按住拖动移动行列；选中多个单元格时显示合并、拆分、对齐的工具条。
- **块拖放**：块手柄的把手是普通的可拖动按钮。开始拖动时设置 `view.dragging`，交给 ProseMirror 处理放下；拖动图像用块的副本，因为 Chrome 会取消图像在被跳过分块里的拖动。
- **公式**（`nodes/math.ts`）：
  - 块级公式就地编辑：上面是实时预览，下面是源码；
  - 行内公式在下方弹出编辑框（`ui/MathEditor.tsx`）；
  - 点击或选中后按 Enter 打开，新插入的公式直接打开，光标在源码末尾；
  - 打开和收起有动画（`motion.ts`：行内弹窗淡入淡出，块级源码区展开收起），系统设置减少动态效果时不播放；
  - 写错时显示 KaTeX 的报错，清空后保存会删掉公式；
  - `$…$`、`$$…$$` 的输入规则照旧。
- **Mermaid**：在 worker 里用 beautiful-mermaid 绘制。它内部的 ELK 初始化在浏览器的 worker 里需要特殊处理，见 `lib/mermaid-worker.ts`。

## 4. 关键约束

- 存储格式不含分块；`chunk` 只存在于编辑器里。
- 打字期间不渲染 React（菜单只在显示的值变化时渲染）。
- 节点视图里不留常驻的原生表单控件；图片说明和 Mermaid 源码的输入框只在编辑时存在。
- 不读取屏幕外分块里元素的位置：会让浏览器把整个分块排版一遍。
- 选中态、拖动线、勾选框都用中性色（`--tk-border-strong`、`--tk-surface-active`、`--tk-fg-faint`），和 studio 的浅色调一致，不用蓝色的 `--tk-focus`。
- 详细的样式约束见 [前端约定](../references/frontend.md#编辑器的长文)。

## 5. 已知限制

- 拖动行列只支持没有合并单元格的表格，有合并单元格时会提示先拆分。
- 拖放块时，放在列表项文字上会进入该列表项（ProseMirror 的默认行为）。
