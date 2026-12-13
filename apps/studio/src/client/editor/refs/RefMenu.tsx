import type { Ref } from "react";
import type { ReferableItem } from "@/api/types";
import { formatTime } from "@/lib/date";
import type { PopupProps } from "../suggestion/render";
import { SuggestionList, type SuggestionListHandle } from "../suggestion/SuggestionList";

/** The list shown after typing "[[": published posts matching what follows. */
export function RefMenu({
  items,
  command,
  ref,
}: PopupProps<ReferableItem> & { ref?: Ref<SuggestionListHandle> | undefined }) {
  return (
    <SuggestionList
      items={items}
      command={command}
      ref={ref}
      label="引用文章"
      empty="没有匹配的已发布文章"
      keyOf={(item) => item.id}
      renderItem={(item) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{item.title}</span>
          <span className="truncate text-caption text-fg-faint">
            {formatTime(item.publishedAt)} · {item.slug}
            {item.private && " · 私密（只有私密文章能引用）"}
          </span>
        </span>
      )}
    />
  );
}
