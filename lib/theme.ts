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

/**
 * Runs in <head> before first paint (app/layout.tsx). Plain ES5, no imports:
 * it is serialised as a string. Mirrors parseTheme — only the two explicit
 * values are honoured, anything else (or blocked storage) means system.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  THEME_KEY,
)});if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export function applyTheme(theme: Theme, root: HTMLElement, storage: Pick<Storage, "setItem" | "removeItem">) {
  if (theme === "system") {
    root.removeAttribute("data-theme");
    storage.removeItem(THEME_KEY);
  } else {
    root.setAttribute("data-theme", theme);
    storage.setItem(THEME_KEY, theme);
  }
}

/** Tells every appearance control on the page that the theme changed. */
export const THEME_CHANGE = "engineerious-theme-change";

/** Changes this page and, where storage allows, later ones. */
export function chooseTheme(theme: Theme) {
  try {
    applyTheme(theme, document.documentElement, localStorage);
  } catch {
    // Storage blocked: still switch this page.
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }
  window.dispatchEvent(new Event(THEME_CHANGE));
}

/** Light when the page is dark now, whoever decided that, and dark when it is light. */
export function oppositeTheme(): Theme {
  const chosen = document.documentElement.getAttribute("data-theme");
  const dark = chosen ? chosen === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  return dark ? "light" : "dark";
}
