import { CODE_LANGUAGES, type CodeLanguage, isCodeLanguage } from "@blog/document/constants";
import CodeBlockBase from "@tiptap/extension-code-block";
import {
  NodeViewContent,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from "@tiptap/react";
import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";

/** How long the copy button shows its check mark. */
const COPIED_MS = 1500;

const PICKER_BUTTON =
  "flex cursor-pointer items-center gap-0.5 rounded-sm outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring disabled:cursor-default disabled:hover:text-inherit [&_svg]:pointer-events-none";

/**
 * The code block's language: a button that opens a menu of languages.
 *
 * Not a native <select>: Chrome checks every form control on the page after the DOM changes, and
 * each one in a block skipped by `content-visibility` (content.css) then has to be laid out; with
 * a hundred code blocks, adding a block stalled for a second. And the menu is mounted only while
 * open: every mounted Radix menu listens to all key presses on the page.
 */
function LanguagePicker({
  language,
  disabled,
  onPick,
}: {
  language: CodeLanguage;
  disabled: boolean;
  onPick: (language: CodeLanguage) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = (
    <>
      {language}
      <ChevronDown className="size-3" />
    </>
  );
  if (!open) {
    return (
      <button
        type="button"
        aria-label="代码语言"
        aria-haspopup="menu"
        disabled={disabled}
        className={PICKER_BUTTON}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
    );
  }
  return (
    <Menu open onOpenChange={setOpen}>
      <MenuTrigger asChild>
        <button type="button" aria-label="代码语言" className={PICKER_BUTTON}>
          {label}
        </button>
      </MenuTrigger>
      <MenuContent
        className="max-h-72 min-w-36 overflow-y-auto"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {CODE_LANGUAGES.map((lang) => (
          <MenuItem key={lang} className="font-mono" onSelect={() => onPick(lang)}>
            <Check className={lang === language ? "" : "invisible"} />
            {lang}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

/**
 * The same markup as the site's code blocks (`figure.code-block` with a `.code-header`), so the
 * shared styles apply: a language picker where the site shows the language, and a copy button.
 */
function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const language = isCodeLanguage(node.attrs.language) ? node.attrs.language : "plaintext";
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(node.textContent);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  }

  return (
    <NodeViewWrapper as="figure" className="code-block" data-language={language}>
      <div contentEditable={false} className="code-header">
        <LanguagePicker
          language={language}
          disabled={!editor.isEditable}
          onPick={(lang) => updateAttributes({ language: lang })}
        />
        <button
          type="button"
          className="code-copy"
          data-copied={copied ? "" : undefined}
          aria-label={copied ? "已复制" : "复制代码"}
          title={copied ? "已复制" : "复制代码"}
          onClick={() => void copy()}
        />
      </div>
      <pre>
        <NodeViewContent<"code"> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}

/** Code block with a language picker and a copy button; `CodeHighlight` colors it. */
export const CodeBlock = CodeBlockBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
}).configure({
  defaultLanguage: "plaintext",
  enableTabIndentation: true,
  tabSize: 2,
});
