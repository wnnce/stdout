import { useSyncExternalStore } from "react";

const KEY = "studio-theme";
const CHOICES = ["auto", "light", "dark"] as const;

export type ThemeChoice = (typeof CHOICES)[number];

/** Parses a stored theme value; anything unknown falls back to following the system. */
export function parseThemeChoice(value: string | null | undefined): ThemeChoice {
  return value === "light" || value === "dark" ? value : "auto";
}

/** Cycles through auto -> light -> dark -> auto. */
export function nextThemeChoice(current: ThemeChoice): ThemeChoice {
  return CHOICES[(CHOICES.indexOf(current) + 1) % CHOICES.length] ?? "auto";
}

/** Resolves whether dark mode is active for a given choice and OS preference. */
export function resolveDark(choice: ThemeChoice, systemDark: boolean): boolean {
  return choice === "dark" || (choice === "auto" && systemDark);
}

interface ThemeSnapshot {
  readonly choice: ThemeChoice;
  readonly dark: boolean;
}

const listeners = new Set<() => void>();
let initialized = false;
let snapshot: ThemeSnapshot = { choice: "auto", dark: false };

function readStored(): ThemeChoice {
  try {
    return parseThemeChoice(window.localStorage.getItem(KEY));
  } catch {
    return "auto";
  }
}

function writeStored(choice: ThemeChoice): void {
  try {
    if (choice === "auto") window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, choice);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

function systemPrefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

function apply(choice: ThemeChoice): void {
  const dark = resolveDark(choice, systemPrefersDark());
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", dark);
  }
  if (snapshot.choice === choice && snapshot.dark === dark) return;
  snapshot = { choice, dark };
  for (const listener of listeners) listener();
}

function ensureInitialized(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  apply(readStored());

  if (typeof window.matchMedia === "function") {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", () => {
      if (snapshot.choice === "auto") apply("auto");
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === KEY) apply(parseThemeChoice(event.newValue));
  });
}

function subscribe(listener: () => void): () => void {
  ensureInitialized();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): ThemeSnapshot {
  ensureInitialized();
  return snapshot;
}

export function setThemeChoice(choice: ThemeChoice): void {
  ensureInitialized();
  writeStored(choice);
  apply(choice);
}

/** The studio's theme choice (`auto` follows the OS live) and resolved dark state. */
export function useTheme(): {
  choice: ThemeChoice;
  dark: boolean;
  setChoice: (choice: ThemeChoice) => void;
  cycle: () => void;
} {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    choice: current.choice,
    dark: current.dark,
    setChoice: setThemeChoice,
    cycle: () => setThemeChoice(nextThemeChoice(current.choice)),
  };
}
