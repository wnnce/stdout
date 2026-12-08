/** Fired on `window` when a header panel opens, so the other one closes; `detail` is its name. */
const OPEN_EVENT = "headerpanel:open";

export interface HeaderPanelOptions {
  readonly header: HTMLElement;
  readonly toggle: HTMLButtonElement;
  readonly panel: HTMLElement;
  /** Tells this panel's open event apart from the other panel's. */
  readonly name: string;
  /** The media query at which the panel's narrow layout no longer applies; it closes then. */
  readonly closeAt: string;
  /** Runs after the panel opens. */
  readonly onOpen?: () => void;
}

export interface HeaderPanel {
  setOpen(next: boolean): void;
  /** Removes every listener (the TOC sets itself up again after a post is unlocked). */
  dispose(): void;
}

/**
 * A disclosure panel that unfolds beneath the sticky header (the mobile menu and the mobile
 * TOC). Only one is open at a time; a click outside the header or Escape closes it.
 */
export function setupHeaderPanel(options: HeaderPanelOptions): HeaderPanel {
  const { header, toggle, panel, name, closeAt, onOpen } = options;
  let open = false;

  function setOpen(next: boolean): void {
    if (open === next) return;
    open = next;
    toggle.setAttribute("aria-expanded", String(open));
    const label = open ? toggle.dataset.labelClose : toggle.dataset.labelOpen;
    if (label) {
      toggle.setAttribute("aria-label", label);
      if (toggle.hasAttribute("title")) toggle.setAttribute("title", label);
    }
    panel.inert = !open;
    if (open) {
      panel.dataset.open = "";
      header.dataset.panelOpen = "";
      window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: name }));
      onOpen?.();
    } else {
      delete panel.dataset.open;
      if (!header.querySelector("[data-open]")) delete header.dataset.panelOpen;
    }
  }

  const onToggle = () => setOpen(!open);
  const onOutside = (event: PointerEvent) => {
    if (open && event.target instanceof Node && !header.contains(event.target)) setOpen(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (open && event.key === "Escape") {
      setOpen(false);
      toggle.focus();
    }
  };
  const onOtherPanel = (event: Event) => {
    if (open && (event as CustomEvent<string>).detail !== name) setOpen(false);
  };
  const wide = matchMedia(closeAt);
  const onBreakpoint = (event: MediaQueryListEvent) => {
    if (event.matches) setOpen(false);
  };

  toggle.addEventListener("click", onToggle);
  document.addEventListener("pointerdown", onOutside);
  document.addEventListener("keydown", onKeyDown);
  window.addEventListener(OPEN_EVENT, onOtherPanel);
  wide.addEventListener("change", onBreakpoint);

  return {
    setOpen,
    dispose() {
      toggle.removeEventListener("click", onToggle);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_EVENT, onOtherPanel);
      wide.removeEventListener("change", onBreakpoint);
    },
  };
}
