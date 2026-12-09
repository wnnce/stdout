/**
 * Search over the Pagefind index built after `astro build`. Pagefind is loaded on first open,
 * so pages carry no search code until it is used. Pagefind keeps one index per `<html lang>`.
 */

/** Delay (ms) before showing the loading indicator so fast local searches do not flicker. */
const LOADING_DELAY_MS = 150;
/** Maximum number of Pagefind results rendered in the command palette. */
const MAX_RESULTS = 10;

interface PagefindResult {
  data(): Promise<{ url: string; excerpt: string; meta: { title?: string } }>;
}
interface Pagefind {
  init(): Promise<void>;
  debouncedSearch(query: string): Promise<{ results: PagefindResult[] } | null>;
}

let pagefind: Promise<Pagefind> | undefined;

function loadPagefind(): Promise<Pagefind> {
  // A runtime URL: the index exists only in the built site, so the bundler must not resolve it.
  const url = "/pagefind/pagefind.js";
  pagefind ??= (import(/* @vite-ignore */ url) as Promise<Pagefind>)
    .then(async (module) => {
      await module.init();
      return module;
    })
    .catch((error: unknown) => {
      // Clear the cached rejection so subsequent attempts can recover from a transient error.
      pagefind = undefined;
      throw error;
    });
  return pagefind;
}

function message(dialog: HTMLElement, key: string): string {
  const template = dialog.querySelector<HTMLTemplateElement>("[data-search-messages]");
  return template?.content.querySelector(`[data-key="${key}"]`)?.textContent ?? "";
}

/** Pagefind excerpts contain only text and <mark>; anything else is escaped. */
export function safeExcerpt(html: string): string {
  return html
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/&lt;mark&gt;/g, "<mark>")
    .replace(/&lt;\/mark&gt;/g, "</mark>");
}

/** Normalizes a Pagefind result URL into a clean root-relative path without trailing slash. */
export function formatResultPath(url: string): string {
  return url.replace(/\/$/, "") || "/";
}

/** Steps the active result index by +1 or -1 with wrap-around; returns -1 when there are no items. */
export function stepSelection(current: number, total: number, delta: 1 | -1): number {
  if (total <= 0) return -1;
  if (current < 0 || current >= total) return delta > 0 ? 0 : total - 1;
  return (current + delta + total) % total;
}

/** Formats a localized result-count template containing `{count}`. */
export function formatCount(template: string, count: number): string {
  return template.replace("{count}", String(count));
}

export function setupSearch(): void {
  const foundDialog = document.querySelector<HTMLDialogElement>("[data-search]");
  const foundInput = foundDialog?.querySelector<HTMLInputElement>("[data-search-input]");
  const foundBody = foundDialog?.querySelector<HTMLElement>("[data-search-body]");
  const foundList = foundDialog?.querySelector<HTMLUListElement>("[data-search-results]");
  const foundStatus = foundDialog?.querySelector<HTMLParagraphElement>("[data-search-status]");
  if (!foundDialog || !foundInput || !foundBody || !foundList || !foundStatus) return;

  const dialog = foundDialog;
  const input = foundInput;
  const body = foundBody;
  const list = foundList;
  const status = foundStatus;
  const clearBtn = dialog.querySelector<HTMLButtonElement>("[data-search-clear]");
  const closeBtn = dialog.querySelector<HTMLButtonElement>("[data-search-close]");
  const footer = dialog.querySelector<HTMLElement>("[data-search-footer]");
  const countEl = dialog.querySelector<HTMLElement>("[data-search-count]");

  const isDev = dialog.dataset.dev !== undefined;
  let items: HTMLAnchorElement[] = [];
  let activeIndex = -1;
  let latest = 0;
  let composing = false;
  let loadingTimer = 0;

  function clearLoadingTimer(): void {
    if (loadingTimer) {
      window.clearTimeout(loadingTimer);
      loadingTimer = 0;
    }
  }

  function syncBody(): void {
    const hasResults = items.length > 0;
    body.hidden = status.hidden && !hasResults;
    input.setAttribute("aria-expanded", String(hasResults));
  }

  function setCount(total: number): void {
    if (!countEl || !footer) return;
    if (total > 0) {
      countEl.textContent = formatCount(message(dialog, "count"), total);
      footer.dataset.hasCount = "";
    } else {
      countEl.textContent = "";
      delete footer.dataset.hasCount;
    }
  }

  function setActive(index: number, scroll = false): void {
    activeIndex = index;
    for (let i = 0; i < items.length; i++) {
      const link = items[i];
      if (!link) continue;
      if (i === index) {
        link.dataset.active = "";
        link.setAttribute("aria-selected", "true");
        if (scroll) link.scrollIntoView({ block: "nearest" });
      } else {
        delete link.dataset.active;
        link.setAttribute("aria-selected", "false");
      }
    }
    const active = index >= 0 ? items[index] : undefined;
    if (active) input.setAttribute("aria-activedescendant", active.id);
    else input.removeAttribute("aria-activedescendant");
  }

  function showStatus(text: string): void {
    items = [];
    list.replaceChildren();
    setActive(-1);
    setCount(0);
    status.textContent = text;
    status.hidden = false;
    syncBody();
  }

  function resetResults(): void {
    clearLoadingTimer();
    items = [];
    list.replaceChildren();
    setActive(-1);
    setCount(0);
    status.hidden = true;
    syncBody();
  }

  function syncClearButton(): void {
    if (clearBtn) clearBtn.hidden = input.value.length === 0;
  }

  const open = () => {
    // Close any open mobile header panel (menu or TOC) before presenting the search modal.
    window.dispatchEvent(new CustomEvent("headerpanel:open", { detail: "search" }));
    if (!dialog.open) dialog.showModal();
    input.select();
    syncClearButton();
    if (isDev) {
      showStatus(message(dialog, "dev"));
    } else {
      // Warm-load Pagefind while the reader starts typing; errors surface on actual search.
      void loadPagefind().catch(() => {});
    }
  };

  for (const button of document.querySelectorAll("[data-search-open]")) {
    button.addEventListener("click", open);
  }

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else open();
    }
  });

  closeBtn?.addEventListener("click", () => dialog.close());
  clearBtn?.addEventListener("click", () => {
    latest++;
    input.value = "";
    syncClearButton();
    if (isDev) showStatus(message(dialog, "dev"));
    else resetResults();
    input.focus();
  });

  dialog.addEventListener("close", () => {
    latest++;
    clearLoadingTimer();
  });

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  dialog.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown") {
      if (items.length === 0) return;
      event.preventDefault();
      setActive(stepSelection(activeIndex, items.length, 1), true);
    } else if (event.key === "ArrowUp") {
      if (items.length === 0) return;
      event.preventDefault();
      setActive(stepSelection(activeIndex, items.length, -1), true);
    } else if (event.key === "Enter" && document.activeElement === input) {
      event.preventDefault();
      const target = items[activeIndex >= 0 ? activeIndex : 0];
      if (target) target.click();
    }
  });

  list.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[role="option"]');
    if (!link) return;
    const index = items.indexOf(link);
    if (index >= 0 && index !== activeIndex) setActive(index, false);
  });

  async function runSearch(): Promise<void> {
    syncClearButton();
    if (isDev) return;
    const query = input.value.trim();
    const run = ++latest;
    clearLoadingTimer();
    if (!query) {
      resetResults();
      return;
    }

    loadingTimer = window.setTimeout(() => {
      if (run === latest && items.length === 0) {
        status.textContent = message(dialog, "loading");
        status.hidden = false;
        syncBody();
      }
    }, LOADING_DELAY_MS);

    try {
      const search = await (await loadPagefind()).debouncedSearch(query);
      if (!search || run !== latest) return;
      const total = search.results.length;
      const results = await Promise.all(search.results.slice(0, MAX_RESULTS).map((r) => r.data()));
      if (run !== latest) return;
      clearLoadingTimer();

      if (results.length === 0) {
        showStatus(message(dialog, "empty"));
        return;
      }

      status.hidden = true;
      const nextLinks: HTMLAnchorElement[] = [];
      const fragment = document.createDocumentFragment();
      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        if (!result) continue;
        const href = formatResultPath(result.url);
        const item = document.createElement("li");
        item.setAttribute("role", "presentation");

        const link = document.createElement("a");
        link.id = `search-result-${i}`;
        link.href = href;
        link.setAttribute("role", "option");
        link.setAttribute("aria-selected", "false");
        link.className = "search-result";

        const head = document.createElement("span");
        head.className = "search-result-head";
        const title = document.createElement("span");
        title.className = "search-result-title";
        title.textContent = result.meta.title ?? href;
        const path = document.createElement("span");
        path.className = "search-result-path";
        path.textContent = href;
        head.append(title, path);

        const excerpt = document.createElement("span");
        excerpt.className = "search-result-excerpt";
        excerpt.innerHTML = safeExcerpt(result.excerpt);

        link.append(head, excerpt);
        item.append(link);
        fragment.append(item);
        nextLinks.push(link);
      }
      items = nextLinks;
      list.replaceChildren(fragment);
      setCount(total);
      setActive(0, false);
      syncBody();
    } catch {
      if (run !== latest) return;
      clearLoadingTimer();
      showStatus(message(dialog, "failed"));
    }
  }

  input.addEventListener("compositionstart", () => {
    composing = true;
  });
  input.addEventListener("compositionend", () => {
    composing = false;
    void runSearch();
  });
  input.addEventListener("input", () => {
    syncClearButton();
    if (!composing) void runSearch();
  });
}
