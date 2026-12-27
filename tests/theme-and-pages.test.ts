// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { paginate } from "@/lib/content/archive-filter";
import { markSheetSeen, SHEET_KEY, SHEET_SEEN, THEME_INIT_SCRIPT, THEME_KEY, applyTheme, parseTheme } from "@/lib/theme";

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute(SHEET_SEEN);
});

describe("the sheet that tears off once a day", () => {
  const seen = () => document.documentElement.hasAttribute(SHEET_SEEN);

  it("is remembered for the rest of the day", () => {
    markSheetSeen(document.documentElement, new Date());
    expect(seen()).toBe(true);
    document.documentElement.removeAttribute(SHEET_SEEN);
    new Function(THEME_INIT_SCRIPT)();
    expect(seen()).toBe(true);
  });

  it("tears again on another day", () => {
    localStorage.setItem(SHEET_KEY, "2020-01-01");
    new Function(THEME_INIT_SCRIPT)();
    expect(seen()).toBe(false);
  });

  it("still settles on this page when storage is blocked", () => {
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    markSheetSeen(document.documentElement, new Date());
    expect(seen()).toBe(true);
    write.mockRestore();
  });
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
