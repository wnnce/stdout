import {
  BLOCK_COLORS,
  CODE_LANGUAGES,
  isBlockColor,
  isCodeLanguage,
} from "@blog/document/constants";
import { Check } from "lucide-react";
import type { Node as PmNode } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";
import { cn } from "@/lib/cn";
import {
  type EditorController,
  type NodeMenuRequest,
  shallowEqual,
  useEditorValue,
} from "../controller";
import { COLOR_NAMES, ColorSwatch } from "./ColorSwatch";
import { Floating } from "./Floating";
import { MathEditor } from "./MathEditor";

const EMOJIS = ["💡", "📌", "✅", "⚠️", "❗", "❓", "🔥", "📝", "🎯", "🚀", "💬", "📖"];

interface Open {
  readonly request: NodeMenuRequest;
  /** The node the menu edits, as it is now (nodes are immutable: a change is a new object). */
  readonly node: PmNode;
}

function selectOpen(state: EditorState, controller: EditorController): Open | null {
  const request = controller.nodeMenu;
  const node = request && state.doc.nodeAt(request.pos);
  return request && node ? { request, node } : null;
}

/** Menus node views ask for: a code block's language, a callout's icon and color, an inline formula. */
export function NodeMenus({ controller }: { controller: EditorController }) {
  const open = useEditorValue(controller, selectOpen, shallowEqual);
  if (!open) return null;
  const { request, node } = open;

  function close() {
    controller.openNodeMenu(null);
  }

  function setAttrs(attrs: Record<string, unknown>, keepOpen = false) {
    const current = controller.view;
    const fresh = current?.state.doc.nodeAt(request.pos);
    if (!current || !fresh) return;
    current.dispatch(
      current.state.tr.setNodeMarkup(request.pos, undefined, { ...fresh.attrs, ...attrs }),
    );
    if (!keepOpen) {
      close();
      current.focus();
    }
  }

  if (request.kind === "math") {
    return (
      <MathEditor
        key={request.pos}
        controller={controller}
        pos={request.pos}
        node={node}
        anchor={request.anchor}
      />
    );
  }

  if (request.kind === "codeLanguage") {
    const language = isCodeLanguage(node.attrs.language) ? node.attrs.language : "plaintext";
    return (
      <Floating anchor={request.anchor} onDismiss={close}>
        <div
          role="menu"
          className="max-h-72 min-w-36 overflow-y-auto rounded-lg border border-border bg-elevated p-1 shadow-popover"
        >
          {CODE_LANGUAGES.map((lang) => (
            <button
              key={lang}
              type="button"
              role="menuitemradio"
              aria-checked={lang === language}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setAttrs({ language: lang })}
              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 font-mono text-small text-fg outline-none hover:bg-surface-hover"
            >
              <Check className={cn("size-4 text-fg-muted", lang !== language && "invisible")} />
              {lang}
            </button>
          ))}
        </div>
      </Floating>
    );
  }

  const color = isBlockColor(node.attrs.color) ? node.attrs.color : null;
  const emoji = String(node.attrs.emoji ?? "");
  return (
    <Floating anchor={request.anchor} onDismiss={close}>
      <div className="w-64 space-y-3 rounded-lg border border-border bg-elevated p-3 shadow-popover">
        <div className="grid grid-cols-6 gap-1">
          {EMOJIS.map((item) => (
            <button
              key={item}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setAttrs({ emoji: item }, true)}
              className={cn(
                "flex size-8 cursor-pointer items-center justify-center rounded-md text-title transition-colors outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-focus-ring",
                item === emoji && "bg-surface-hover",
              )}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {BLOCK_COLORS.map((item) => (
            <ColorSwatch
              key={item}
              color={item}
              kind="soft"
              active={item === color}
              label={COLOR_NAMES[item]}
              onClick={() => setAttrs({ color: item }, true)}
            />
          ))}
        </div>
      </div>
    </Floating>
  );
}
