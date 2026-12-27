/**
 * Light / dark / system appearance. "system" stores nothing and sets no
 * attribute, so the prefers-color-scheme media query in app/globals.css decides.
 */
export const THEME_KEY = "engineerious-theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export function parseTheme(value: unknown): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

/** The UTC day on which the home page last tore yesterday's sheet off. Once a day is enough. */
export const SHEET_KEY = "engineerious-sheet";
export const SHEET_SEEN = "data-sheet-seen";

/**
 * Runs in <head> before first paint (app/layout.tsx). Plain ES5, no imports:
 * it is serialised as a string. Mirrors parseTheme — only the two explicit
 * values are honoured, anything else (or blocked storage) means system.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage,r=document.documentElement,t=s.getItem(${JSON.stringify(
  THEME_KEY,
)});if(t==="light"||t==="dark")r.setAttribute("data-theme",t);if(s.getItem(${JSON.stringify(
  SHEET_KEY,
)})===new Date().toISOString().slice(0,10))r.setAttribute(${JSON.stringify(SHEET_SEEN)},"")}catch(e){}})()`;

/** Remembers that today's sheet has been uncovered, for this page and for later visits today. */
export function markSheetSeen(root: HTMLElement, now: Date) {
  root.setAttribute(SHEET_SEEN, "");
  try {
    localStorage.setItem(SHEET_KEY, now.toISOString().slice(0, 10));
  } catch {
    // Storage blocked: the sheet tears again on the next visit.
  }
}

export function applyTheme(theme: Theme, root: HTMLElement, storage: Pick<Storage, "setItem" | "removeItem">) {
  if (theme === "system") {
    root.removeAttribute("data-theme");
    storage.removeItem(THEME_KEY);
  } else {
    root.setAttribute("data-theme", theme);
    storage.setItem(THEME_KEY, theme);
  }
}
