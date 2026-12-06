import { useState } from "react";

const KEY = "studio-theme";

/** The studio's own light or dark look (index.html applies the saved one before first paint). */
export function useDarkMode(): { dark: boolean; toggle: () => void } {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  return {
    dark,
    toggle: () => {
      const next = !dark;
      setDark(next);
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem(KEY, next ? "dark" : "light");
      } catch {
        // Private mode: the choice lasts for this page only.
      }
    },
  };
}
