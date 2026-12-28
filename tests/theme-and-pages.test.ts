// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { paginate } from "@/lib/content/archive-filter";
import { applyTheme, chooseTheme, oppositeTheme, parseTheme, THEME_CHANGE, THEME_INIT_SCRIPT, THEME_KEY } from "@/lib/theme";

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  vi.unstubAllGlobals();
});

describe("theme", () => {
  it("honours only light and dark; everything else is system", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    for (const v of [null, "", "blue", 1]) expect(parseTheme(v)).toBe("system");
  });

  it("stores explicit choices and clears them for system", () => {
    const root = document.documentElement;
    applyTheme("dark", root, localStorage);
    expect(root.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    applyTheme("system", root, localStorage);
    expect(root.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("the head script applies a stored theme and ignores junk", () => {
    localStorage.setItem(THEME_KEY, "dark");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe("dark");

    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem(THEME_KEY, "<img onerror>");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });
});

describe("switching the theme", () => {
  const root = document.documentElement;

  it("tells the other controls on the page", () => {
    const heard = vi.fn();
    window.addEventListener(THEME_CHANGE, heard);
    chooseTheme("dark");
    window.removeEventListener(THEME_CHANGE, heard);
    expect([root.dataset.theme, localStorage.getItem(THEME_KEY), heard.mock.calls.length]).toEqual(["dark", "dark", 1]);
  });

  it("still works on this page when storage is blocked", () => {
    const blocked = () => { throw new Error("blocked"); };
    const spies = [vi.spyOn(Storage.prototype, "setItem"), vi.spyOn(Storage.prototype, "removeItem")].map((spy) => spy.mockImplementation(blocked));
    chooseTheme("dark");
    expect(root.dataset.theme).toBe("dark");
    chooseTheme("system");
    expect(root.hasAttribute("data-theme")).toBe(false);
    for (const spy of spies) spy.mockRestore();
  });

  it("goes to the opposite of what is showing, whoever chose that", () => {
    const device = (dark: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: dark }));
    device(true);
    expect(oppositeTheme()).toBe("light");
    device(false);
    expect(oppositeTheme()).toBe("dark");
    root.dataset.theme = "dark";
    expect(oppositeTheme()).toBe("light");
    root.dataset.theme = "light";
    device(true);
    expect(oppositeTheme()).toBe("dark");
  });
});

describe("paginate", () => {
  const rows = Array.from({ length: 45 }, (_, i) => i);

  it("slices pages and counts them", () => {
    expect(paginate(rows, 1)).toMatchObject({ page: 1, pages: 3, rows: rows.slice(0, 20) });
    expect(paginate(rows, 3).rows).toEqual(rows.slice(40));
  });

  it("clamps out-of-range and junk pages", () => {
    expect(paginate(rows, 9).page).toBe(3);
    expect(paginate(rows, 0).page).toBe(1);
    expect(paginate(rows, Number.NaN).page).toBe(1);
    expect(paginate([], 4)).toEqual({ page: 1, pages: 1, rows: [] });
  });
});
