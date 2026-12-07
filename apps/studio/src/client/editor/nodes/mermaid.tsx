import { mergeAttributes, Node } from "@tiptap/core";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mermaid: {
      insertMermaid: () => ReturnType;
    };
  }
}

const SAMPLE = "graph TD\n  A[开始] --> B{判断}\n  B -->|是| C[处理]\n  B -->|否| D[结束]";

type MermaidApi = typeof import("mermaid").default;
let mermaidLoader: Promise<MermaidApi> | undefined;
let queue: Promise<unknown> = Promise.resolve();
let counter = 0;

/**
 * Renders a diagram to light and dark SVGs. Mermaid keeps global configuration, so renders run
 * one at a time.
 */
function renderDiagram(code: string): Promise<{ light: string; dark: string }> {
  mermaidLoader ??= import("mermaid").then((module) => module.default);
  const task = queue.then(async () => {
    const mermaid = await mermaidLoader;
    if (!mermaid) throw new Error("mermaid failed to load");
    const render = async (theme: "default" | "dark") => {
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme });
      counter += 1;
      const { svg } = await mermaid.render(`mermaid-${counter}`, code);
      return svg;
    };
    return { light: await render("default"), dark: await render("dark") };
  });
  queue = task.catch(() => undefined);
  return task;
}

function Svg({ className, html }: { className: string; html: string }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG produced by mermaid in strict mode
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

function MermaidView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const code = String(node.attrs.code ?? "");
  const [draft, setDraft] = useState(code);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(!node.attrs.svgLight);
  const rendered = Boolean(node.attrs.svgLight);

  // Re-render shortly after typing stops and store the SVGs in the document. A failed render
  // clears the SVGs (readers then see the source) and is not retried until the code changes.
  useEffect(() => {
    if (draft === code && (rendered || error !== null)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      renderDiagram(draft)
        .then(({ light, dark }) => {
          if (cancelled) return;
          setError(null);
          updateAttributes({ code: draft, svgLight: light, svgDark: dark });
        })
        .catch((reason: unknown) => {
          if (cancelled) return;
          setError(reason instanceof Error ? reason.message : String(reason));
          updateAttributes({ code: draft, svgLight: null, svgDark: null });
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, code, rendered, error, updateAttributes]);

  const showEditor = editor.isEditable && (editing || selected);

  return (
    <NodeViewWrapper className={cn("mermaid", selected && "is-selected")} data-drag-handle>
      {node.attrs.svgLight ? (
        <button
          type="button"
          className="mermaid-preview block w-full cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          onClick={() => setEditing(true)}
          aria-label="编辑图表"
        >
          <Svg className="mermaid-light" html={node.attrs.svgLight} />
          <Svg className="mermaid-dark" html={node.attrs.svgDark ?? node.attrs.svgLight} />
        </button>
      ) : null}
      {showEditor ? (
        <div className="mt-2 space-y-1" contentEditable={false}>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => setEditing(false)}
            spellCheck={false}
            rows={Math.min(16, Math.max(4, draft.split("\n").length + 1))}
            className="w-full resize-y rounded-md border border-border bg-surface p-3 font-mono text-small text-fg transition-[border-color,box-shadow] duration-150 outline-none hover:border-border-strong focus:border-focus focus:ring-2 focus:ring-focus-ring"
            aria-label="Mermaid 代码"
          />
          {error ? <p className="text-caption text-danger-text">{error}</p> : null}
        </div>
      ) : null}
    </NodeViewWrapper>
  );
}

/** A Mermaid diagram. The SVGs are rendered in the browser and saved with the document. */
export const Mermaid = Node.create({
  name: "mermaid",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      code: { default: SAMPLE },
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
    return ReactNodeViewRenderer(MermaidView);
  },

  addCommands() {
    return {
      insertMermaid:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { code: SAMPLE } }),
    };
  },
});
