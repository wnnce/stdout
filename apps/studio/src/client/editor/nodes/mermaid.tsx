import { mergeAttributes, Node } from "@tiptap/core";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { diagramAttrs, drawDiagram } from "@/lib/diagram";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mermaid: {
      insertMermaid: () => ReturnType;
    };
  }
}

const SAMPLE = "graph TD\n  A[开始] --> B{判断}\n  B -->|是| C[处理]\n  B -->|否| D[结束]";

/** Edits reach the document this long after typing stops. */
const COMMIT_DELAY_MS = 400;

function Svg({ className, html }: { className?: string; html: string }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized beautiful-mermaid output, or official Mermaid's in strict mode
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** The SVG the site draws for `code`; undefined while the worker is still drawing it. */
function useDrawn(code: string): string | null | undefined {
  const [result, setResult] = useState<{ code: string; svg: string | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void drawDiagram(code).then((svg) => {
      if (!cancelled) setResult({ code, svg });
    });
    return () => {
      cancelled = true;
    };
  }, [code]);
  return result?.code === code ? result.svg : undefined;
}

/**
 * Shows the diagram as readers will see it, worked out from the code; the document changes only
 * when the code is edited.
 */
function MermaidView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const code = String(node.attrs.code ?? "");
  const saved = typeof node.attrs.svgLight === "string" ? node.attrs.svgLight : null;
  const savedDark = typeof node.attrs.svgDark === "string" ? node.attrs.svgDark : saved;
  const drawn = useDrawn(code);
  const [draft, setDraft] = useState(code);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  // The code changed from outside (undo, a restored revision): start over from it.
  const [seen, setSeen] = useState(code);
  if (code !== seen) {
    setSeen(code);
    setDraft(code);
  }

  useEffect(() => {
    if (draft === code) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void diagramAttrs(draft).then((result) => {
        if (cancelled) return;
        setError(result.error);
        updateAttributes(result.attrs);
      });
    }, COMMIT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, code, updateAttributes]);

  // The site's own drawing wins; saved SVGs are the fallback for types it cannot draw.
  const picture = drawn ? (
    <Svg html={drawn} />
  ) : saved && savedDark ? (
    <>
      <Svg className="mermaid-light" html={saved} />
      <Svg className="mermaid-dark" html={savedDark} />
    </>
  ) : null;
  const nothingToShow = !picture && drawn !== undefined;
  const showEditor = editor.isEditable && (editing || selected || nothingToShow);

  return (
    <NodeViewWrapper
      as="figure"
      className={cn("mermaid", selected && "is-selected")}
      data-drag-handle
    >
      {picture ? (
        <button
          type="button"
          className="mermaid-preview block w-full cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          onClick={() => setEditing(true)}
          aria-label="编辑图表"
        >
          {picture}
        </button>
      ) : null}
      {showEditor ? (
        <div className="mt-2 space-y-1 text-left" contentEditable={false}>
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

/**
 * A Mermaid diagram. The site draws most types itself; `svgLight` and `svgDark` hold official
 * Mermaid's output only for the types it cannot (see `lib/diagram.ts`).
 */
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
