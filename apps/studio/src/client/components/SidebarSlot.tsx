import { createContext, useContext } from "react";

export interface SidebarParts {
  /** A place under "文章" a page can render into with a portal (the posts page's categories). */
  readonly slot: HTMLElement;
  /** The "文章" link itself, which the posts page also uses as a drop target. */
  readonly postsLink: HTMLElement | null;
}

/**
 * What the app sidebar lends the page. Null while the sidebar does not show it (collapsed, or a
 * narrow screen): the page then shows the same things in its own flow.
 */
export const SidebarSlotContext = createContext<SidebarParts | null>(null);

export function useSidebarSlot(): SidebarParts | null {
  return useContext(SidebarSlotContext);
}
