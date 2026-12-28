"use client";

import { useSyncExternalStore } from "react";

import { chooseTheme, parseTheme, THEME_CHANGE, THEME_KEY, type Theme } from "@/lib/theme";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(THEME_CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(THEME_CHANGE, onChange);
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
        onChange={(event) => chooseTheme(parseTheme(event.target.value))}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
