import { mergeAttributes, Node } from "@tiptap/core";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { AlertCircle, Code2, Eye, Loader2 } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { diagramAttrs, drawDiagram } from "@/lib/diagram";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mermaid: {
      insertMermaid: () => ReturnType;
    };
  }
}

const PLACEHOLDER = "graph TD\n  A[开始] --> B{判断}\n  B -->|是| C[处理]\n  B -->|否| D[结束]";

/** Background Worker-only sync while typing so valid diagrams commit before the user navigates away. */
const SILENT_SYNC_DELAY_MS = 400;
const DEFAULT_EDITOR_HEIGHT = 200;
const MIN_EDITOR_HEIGHT = 160;
const MAX_EDITOR_HEIGHT = 420;
const INDENT = "  ";

/** Newly inserted blocks open straight into the source view; existing ones open on the diagram. */
let openInserted = false;
function takeOpenInserted(): boolean {
  if (!openInserted) return false;
  openInserted = false;
  return true;
}

/** Inserts or removes 2-space indentation on the caret or every selected line. */
function editIndent(
  value: string,
  start: number,
  end: number,
  outdent: boolean,
): { value: string; start: number; end: number } {
  if (!outdent && start === end) {
    return {
      value: `${value.slice(0, start)}${INDENT}${value.slice(end)}`,
      start: start + INDENT.length,
      end: start + INDENT.length,
    };
  }
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const block = value.slice(lineStart, end);
  const lines = block.split("\n");
  let firstDelta = 0;
  let totalDelta = 0;
  const updated = lines.map((line, index) => {
    if (!outdent) {
      if (index === 0) firstDelta = INDENT.length;
      totalDelta += INDENT.length;
      return `${INDENT}${line}`;
    }
    const removed = line.startsWith(INDENT) ? INDENT.length : line.startsWith(" ") ? 1 : 0;
    if (index === 0) firstDelta = -removed;
    totalDelta -= removed;
    return line.slice(removed);
  });
  return {
    value: `${value.slice(0, lineStart)}${updated.join("\n")}${value.slice(end)}`,
    start: Math.max(lineStart, start + firstDelta),
    end: Math.max(lineStart, end + totalDelta),
  };
}

function Svg({ className, html }: { className?: string; html: string }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized beautiful-mermaid output, or official Mermaid's in strict mode
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** The SVG the site draws for `code`; undefined while the worker is still drawing it. */
function useDrawn(code: string): string | null | undefined {
  const [result, setResult] = useState<{ code: string; svg: string | null } | null>(null);
  useEffect(() => {
    if (!code.trim()) return;
    let cancelled = false;
    void drawDiagram(code).then((svg) => {
      if (!cancelled) setResult({ code, svg });
    });
    return () => {
      cancelled = true;
    };
  }, [code]);
  if (!code.trim()) return null;
  return result?.code === code ? result.svg : undefined;
}

/**
 * Pure toggle between the rendered diagram and its Mermaid source via the header button. Entering
 * source mode locks the textarea to the diagram's previous height (clamped, with inner scroll) to
 * prevent layout jumps; newly inserted blocks start blank directly in source mode.
 */
function MermaidView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const code = String(node.attrs.code ?? "");
  const saved = typeof node.attrs.svgLight === "string" ? node.attrs.svgLight : null;
  const savedDark = typeof node.attrs.svgDark === "string" ? node.attrs.svgDark : saved;
  const drawn = useDrawn(code);
  const [editing, setEditing] = useState(() => editor.isEditable && takeOpenInserted());
  const [editorHeight, setEditorHeight] = useState(DEFAULT_EDITOR_HEIGHT);
  const [draft, setDraft] = useState(code);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const requestIdRef = useRef(0);

  // The code changed from outside (undo, a restored revision): start over from it.
  const [seen, setSeen] = useState(code);
  if (code !== seen) {
    setSeen(code);
    setDraft(code);
    setError(null);
  }

  // The site's own drawing wins; saved SVGs are the fallback for types it cannot draw.
  const picture = drawn ? (
    <Svg html={drawn} />
  ) : saved && savedDark ? (
    <>
      <Svg className="mermaid-light" html={saved} />
      <Svg className="mermaid-dark" html={savedDark} />
    </>
  ) : null;

  // Lightweight background sync while typing: only commits when beautiful-mermaid succeeds, never
  // loads official Mermaid or flashes errors mid-edit.
  useEffect(() => {
    if (!editing || draft === code || !draft.trim()) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void drawDiagram(draft).then((svg) => {
        if (cancelled || !svg) return;
        updateAttributes({ code: draft, svgLight: null, svgDark: null });
      });
    }, SILENT_SYNC_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [editing, draft, code, updateAttributes]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  async function commit(mode: "stay-on-error" | "always-close") {
    const id = ++requestIdRef.current;
    const source = draft;
    if (!source.trim()) {
      if (source !== code) updateAttributes({ code: source, svgLight: null, svgDark: null });
      if (mode === "stay-on-error") {
        setError("请输入 Mermaid 图表代码");
      } else {
        setError(null);
        setEditing(false);
      }
      return;
    }
    if (source === code && picture) {
      setError(null);
      setEditing(false);
      return;
    }
    setChecking(true);
    const result = await diagramAttrs(source);
    if (requestIdRef.current !== id) return;
    setChecking(false);
    updateAttributes(result.attrs);
    if (result.error) {
      setError(result.error);
      if (mode === "always-close") setEditing(false);
    } else {
      setError(null);
      setEditing(false);
    }
  }

  const closeOnOutside = useEffectEvent(() => {
    void commit("always-close");
  });

  useEffect(() => {
    if (!editing) return;
    textareaRef.current?.focus();
    // Tiptap's `focus()` command refocuses the editor inside a `requestAnimationFrame`; run one
    // frame after it so newly inserted Mermaid blocks keep the caret inside the textarea.
    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    });
    function onPointerDown(event: PointerEvent) {
      const root = rootRef.current;
      if (root && event.target instanceof globalThis.Node && !root.contains(event.target)) {
        closeOnOutside();
      }
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      cancelAnimationFrame(outerFrame);
      cancelAnimationFrame(innerFrame);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [editing]);

  function openEditor() {
    if (!editor.isEditable) return;
    const height = previewRef.current?.getBoundingClientRect().height;
    if (height && height > 0) {
      setEditorHeight(Math.round(Math.min(MAX_EDITOR_HEIGHT, Math.max(MIN_EDITOR_HEIGHT, height))));
    } else {
      setEditorHeight(DEFAULT_EDITOR_HEIGHT);
    }
    setEditing(true);
  }

  function applyDraft(next: string) {
    requestIdRef.current += 1;
    setChecking(false);
    setDraft(next);
    setError(null);
  }

  const isEmpty = !code.trim();
  const loadingDiagram = !isEmpty && !picture && drawn === undefined;
  const showSource = editor.isEditable && editing;

  return (
    <NodeViewWrapper
      as="figure"
      className="mermaid"
      data-selected={selected ? "" : undefined}
      data-editing={showSource ? "" : undefined}
    >
      <div ref={rootRef}>
        <div
          contentEditable={false}
          className="flex h-8 items-center justify-between border-b border-border-subtle bg-surface/60 px-3 font-mono text-caption text-fg-faint select-none"
        >
          <span>mermaid</span>
          {editor.isEditable && (
            <button
              type="button"
              disabled={checking}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                if (showSource) void commit("stay-on-error");
                else openEditor();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-sm px-1.5 py-0.5 font-sans text-caption text-fg-muted transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-50"
            >
              {showSource ? (
                <>
                  {checking ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Eye className="size-3.5" />
                  )}
                  预览
                </>
              ) : (
                <>
                  <Code2 className="size-3.5" />
                  源码
                </>
              )}
            </button>
          )}
        </div>

        {showSource ? (
          <div className="bg-surface text-left">
            <textarea
              ref={textareaRef}
              value={draft}
              draggable={false}
              style={{ height: `${editorHeight}px` }}
              onChange={(event) => applyDraft(event.target.value)}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onDragStart={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Tab" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  const textarea = event.currentTarget;
                  const next = editIndent(
                    draft,
                    textarea.selectionStart,
                    textarea.selectionEnd,
                    event.shiftKey,
                  );
                  applyDraft(next.value);
                  requestAnimationFrame(() => {
                    textarea.setSelectionRange(next.start, next.end);
                  });
                  return;
                }
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void commit("stay-on-error");
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  void commit("always-close");
                }
              }}
              spellCheck={false}
              placeholder={PLACEHOLDER}
              className="block w-full resize-y overflow-y-auto bg-transparent px-3.5 py-3 font-mono text-small leading-relaxed text-fg caret-fg outline-none placeholder:text-fg-faint"
              aria-label="Mermaid 代码"
            />
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 border-t border-danger-line bg-danger-soft px-3.5 py-2.5 text-caption text-danger-text"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium">
                    {!draft.trim() ? error : "图表语法有误，暂无法渲染"}
                  </p>
                  {draft.trim() && (
                    <pre className="overflow-x-auto font-mono whitespace-pre-wrap opacity-90">
                      {error}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div ref={previewRef} className="mermaid-preview p-4">
            {picture ? (
              picture
            ) : loadingDiagram ? (
              <div className="flex min-h-40 items-center justify-center text-caption text-fg-faint">
                图表渲染中…
              </div>
            ) : (
              <div className="flex min-h-32 flex-col items-center justify-center gap-1.5 text-center">
                <span className="inline-flex items-center gap-1.5 text-small font-medium text-fg-muted">
                  <AlertCircle
                    className={cn("size-4", isEmpty ? "text-fg-faint" : "text-danger-text")}
                  />
                  {isEmpty ? "图表代码为空" : "图表语法有误，暂无法渲染"}
                </span>
                {error && !isEmpty && (
                  <pre className="max-w-full overflow-x-auto font-mono text-caption whitespace-pre-wrap text-danger-text">
                    {error}
                  </pre>
                )}
                {editor.isEditable && (
                  <span className="text-caption text-fg-faint">点击右上角“源码”编辑</span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}

/**
 * A Mermaid diagram. The site draws most types itself; `svgLight` and `svgDark` hold official
 * Mermaid's output only for the types it cannot (see `lib/diagram.ts`).
 */
export const Mermaid = Node.create({
  name: "mermaid",
  group: "block",
  atom: true,
  // BlockHandle handles block dragging; native draggable on the outer wrapper breaks textarea selection.
  draggable: false,

  addAttributes() {
    return {
      code: { default: "" },
      svgLight: { default: null, renderHTML: () => ({}) },
      svgDark: { default: null, renderHTML: () => ({}) },
    };
  },

  parseHTML() {
    return [{ tag: "figure.mermaid" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { class: "mermaid" })];
  },

  addNodeView() {
    const render = ReactNodeViewRenderer(MermaidView);
    return (props) => {
      const view = render(props);
      // Leaf ReactNodeView ignores DOM mutations except "selection" by default in Tiptap, which
      // causes ProseMirror to steal focus back when clicking the source <textarea>.
      view.ignoreMutation = () => true;
      return view;
    };
  },

  addCommands() {
    return {
      insertMermaid:
        () =>
        ({ commands }) => {
          openInserted = true;
          return commands.insertContent({ type: this.name, attrs: { code: "" } });
        },
    };
  },
});
