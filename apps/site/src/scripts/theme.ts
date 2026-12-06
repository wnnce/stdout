interface ThemeConfig {
  mode: "single" | "select" | "light-dark-auto";
  fallback: string;
  ids: string[];
  types: Record<string, "light" | "dark">;
  light: string;
  dark: string;
}

declare global {
  interface Window {
    __theme?: ThemeConfig;
  }
}

const KEY = "blog-theme";

function save(value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

/** Applies a theme id and tells listeners (Giscus) about it. */
export function applyTheme(id: string): void {
  const config = window.__theme;
  const root = document.documentElement;
  root.dataset.theme = id;
  root.classList.toggle("dark", config?.types[id] === "dark");
  window.dispatchEvent(new CustomEvent("themechange", { detail: id }));
}

/** Binds every theme control on the page (the header and the mobile drawer each have one). */
export function setupTheme(): void {
  const config = window.__theme;
  if (!config) return;
  const root = document.documentElement;

  const selects = [...document.querySelectorAll<HTMLSelectElement>("[data-theme-select]")];
  for (const select of selects) {
    select.value = root.dataset.theme ?? config.fallback;
    select.addEventListener("change", () => {
      save(select.value);
      applyTheme(select.value);
      for (const other of selects) other.value = select.value;
    });
  }

  const toggles = document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]");
  if (toggles.length === 0) return;
  const media = matchMedia("(prefers-color-scheme: dark)");
  const resolve = (choice: string) =>
    choice === "dark" || (choice === "auto" && media.matches) ? config.dark : config.light;
  for (const toggle of toggles) {
    // auto → light → dark → auto; the icons and labels follow `data-theme-choice` via CSS.
    toggle.addEventListener("click", () => {
      const order = ["auto", "light", "dark"];
      const current = root.dataset.themeChoice ?? "auto";
      const next = order[(order.indexOf(current) + 1) % order.length] ?? "auto";
      root.dataset.themeChoice = next;
      save(next === "auto" ? null : next);
      applyTheme(resolve(next));
    });
  }
  media.addEventListener("change", () => {
    if ((root.dataset.themeChoice ?? "auto") === "auto") applyTheme(resolve("auto"));
  });
}
