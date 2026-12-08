import { setupHeaderPanel } from "./panel";

/** The mobile navigation panel inside the sticky header; the inline nav takes over at `sm`. */
export function setupMobileMenu(): void {
  const header = document.querySelector<HTMLElement>("[data-site-header]");
  const toggle = document.querySelector<HTMLButtonElement>("[data-menu-toggle]");
  const panel = document.querySelector<HTMLElement>("[data-menu-panel]");
  if (!header || !toggle || !panel) return;
  setupHeaderPanel({ header, toggle, panel, name: "menu", closeAt: "(width >= 40rem)" });
}
