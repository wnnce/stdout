import type { Ref } from "react";
import type { BlockCommand } from "../blocks";
import type { PopupProps } from "../suggestion/render";
import { SuggestionList, type SuggestionListHandle } from "../suggestion/SuggestionList";

/** The list shown after typing "/". */
export function SlashMenu({
  items,
  command,
  ref,
}: PopupProps<BlockCommand> & { ref?: Ref<SuggestionListHandle> | undefined }) {
  return (
    <SuggestionList
      items={items}
      command={command}
      ref={ref}
      label="插入块"
      empty="没有匹配的块"
      keyOf={(item) => item.key}
      renderItem={(item) => {
        const Icon = item.icon;
        return (
          <>
            <Icon className="size-4 shrink-0 text-fg-faint group-data-[selected]:text-fg" />
            {item.title}
          </>
        );
      }}
    />
  );
}
