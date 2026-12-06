import { CODE_LANGUAGES, isCodeLanguage } from "@blog/document/constants";
import CodeBlockBase from "@tiptap/extension-code-block";
import {
  NodeViewContent,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from "@tiptap/react";
import { useState } from "react";

/** How long the copy button shows its check mark. */
const COPIED_MS = 1500;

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
        <select
          value={language}
          disabled={!editor.isEditable}
          onChange={(event) => updateAttributes({ language: event.target.value })}
          aria-label="代码语言"
          className="cursor-pointer bg-transparent outline-none"
        >
          {CODE_LANGUAGES.map((lang) => (
            <option key={lang} value={lang}>
              {lang}
            </option>
          ))}
        </select>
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
