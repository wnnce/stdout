import type { ThemeConfig } from "./contracts";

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

/** The order the light/dark toggle cycles through. */
const CHOICES = ["auto", "light", "dark"] as const;
export type ThemeChoice = (typeof CHOICES)[number];

/** The toggle's next choice: auto → light → dark → auto. Anything unknown starts over. */
export function nextChoice(current: string | undefined): ThemeChoice {
  const index = CHOICES.indexOf(current as ThemeChoice);
  return CHOICES[(index + 1) % CHOICES.length] ?? "auto";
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
    // The icons and labels follow `data-theme-choice` via CSS.
    toggle.addEventListener("click", () => {
      const next = nextChoice(root.dataset.themeChoice ?? "auto");
      root.dataset.themeChoice = next;
      save(next === "auto" ? null : next);
      applyTheme(resolve(next));
    });
  }
  media.addEventListener("change", () => {
    if ((root.dataset.themeChoice ?? "auto") === "auto") applyTheme(resolve("auto"));
  });
}
