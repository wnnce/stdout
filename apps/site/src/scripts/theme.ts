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

/** Applies the light or the dark theme and tells listeners (Giscus) about it. */
function applyTheme(config: ThemeConfig, dark: boolean): void {
  const id = dark ? config.dark : config.light;
  const root = document.documentElement;
  root.dataset.theme = id;
  root.classList.toggle("dark", dark);
  window.dispatchEvent(new CustomEvent("themechange", { detail: id }));
}

/** Binds every theme toggle on the page (the header and the mobile drawer each have one). */
export function setupTheme(): void {
  const config = window.__theme;
  if (!config) return;
  const root = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: dark)");
  const isDark = (choice: string) => choice === "dark" || (choice === "auto" && media.matches);
  for (const toggle of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) {
    // The icons and labels follow `data-theme-choice` via CSS.
    toggle.addEventListener("click", () => {
      const next = nextChoice(root.dataset.themeChoice ?? "auto");
      root.dataset.themeChoice = next;
      save(next === "auto" ? null : next);
      applyTheme(config, isDark(next));
    });
  }
  media.addEventListener("change", () => {
    if ((root.dataset.themeChoice ?? "auto") === "auto") applyTheme(config, isDark("auto"));
  });
}
