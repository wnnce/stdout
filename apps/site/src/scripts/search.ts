/**
 * Search over the Pagefind index built after `astro build`. Pagefind is loaded on first open,
 * so pages carry no search code until it is used. Pagefind keeps one index per `<html lang>`.
 */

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
  pagefind ??= (import(/* @vite-ignore */ url) as Promise<Pagefind>).then(async (module) => {
    await module.init();
    return module;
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

export function setupSearch(): void {
  const dialog = document.querySelector<HTMLDialogElement>("[data-search]");
  const input = dialog?.querySelector<HTMLInputElement>("[data-search-input]");
  const list = dialog?.querySelector<HTMLUListElement>("[data-search-results]");
  const status = dialog?.querySelector<HTMLParagraphElement>("[data-search-status]");
  if (!dialog || !input || !list || !status) return;

  const open = () => {
    if (!dialog.open) dialog.showModal();
    input.select();
    if (dialog.dataset.dev !== undefined) {
      status.textContent = message(dialog, "dev");
      status.hidden = false;
    }
  };
  for (const button of document.querySelectorAll("[data-search-open]")) {
    button.addEventListener("click", open);
  }
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      open();
    }
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  let latest = 0;
  input.addEventListener("input", async () => {
    if (dialog.dataset.dev !== undefined) return;
    const query = input.value.trim();
    const run = ++latest;
    if (!query) {
      list.replaceChildren();
      status.hidden = true;
      return;
    }
    const search = await (await loadPagefind()).debouncedSearch(query);
    if (!search || run !== latest) return;
    const results = await Promise.all(search.results.slice(0, 10).map((r) => r.data()));
    if (run !== latest) return;
    status.hidden = results.length > 0;
    status.textContent = message(dialog, "empty");
    list.replaceChildren(
      ...results.map((result) => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = result.url.replace(/\/$/, "");
        link.className = "search-result";
        const title = document.createElement("span");
        title.className = "search-result-title";
        title.textContent = result.meta.title ?? result.url;
        const excerpt = document.createElement("span");
        excerpt.className = "search-result-excerpt";
        excerpt.innerHTML = safeExcerpt(result.excerpt);
        link.append(title, excerpt);
        item.append(link);
        return item;
      }),
    );
  });
}
