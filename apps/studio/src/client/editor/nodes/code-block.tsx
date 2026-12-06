import CodeBlockBase from "@tiptap/extension-code-block";
import {
  NodeViewContent,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from "@tiptap/react";
import { CODE_LANGUAGES, isCodeLanguage } from "@blog/document/constants";

function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const language = isCodeLanguage(node.attrs.language) ? node.attrs.language : "plaintext";
  return (
    <NodeViewWrapper className="code-block" data-language={language}>
      <div contentEditable={false} className="code-block-toolbar">
        <select
          value={language}
          disabled={!editor.isEditable}
          onChange={(event) => updateAttributes({ language: event.target.value })}
          aria-label="代码语言"
          className="cursor-pointer rounded-sm bg-transparent text-caption text-fg-faint outline-none hover:text-fg"
        >
          {CODE_LANGUAGES.map((lang) => (
            <option key={lang} value={lang}>
              {lang}
            </option>
          ))}
        </select>
      </div>
      <pre>
        <NodeViewContent<"code"> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}

/** Code block with a language picker. Highlighting happens in the server renderer. */
export const CodeBlock = CodeBlockBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
}).configure({
  defaultLanguage: "plaintext",
  enableTabIndentation: true,
  tabSize: 2,
});
