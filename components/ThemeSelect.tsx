"use client";

import { useSyncExternalStore } from "react";

import { THEME_KEY, applyTheme, parseTheme, type Theme } from "@/lib/theme";

const CHANGE = "engineerious-theme-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

function read(): Theme {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

/** Appearance control. The server renders "System"; the stored choice takes over on hydration. */
export function ThemeSelect() {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);

  return (
    <label className="inline-flex items-center gap-2">
      <span>Appearance</span>
      <select
        className="min-h-11 rounded-[5px] border border-border-input bg-surface px-2 text-fg"
        value={theme}
        onChange={(event) => {
          try {
            applyTheme(parseTheme(event.target.value), document.documentElement, localStorage);
          } catch {
            // Storage blocked: still switch this page.
            const next = parseTheme(event.target.value);
            if (next === "system") document.documentElement.removeAttribute("data-theme");
            else document.documentElement.setAttribute("data-theme", next);
          }
          window.dispatchEvent(new Event(CHANGE));
        }}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
