import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { STORY_TOPICS } from "@/lib/story-topics";

/** Every pair of colours that text is set in must be readable in both themes (WCAG AA, 4.5 to 1). */
const css = readFileSync(join(process.cwd(), "app", "globals.css"), "utf8");
const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})\b/g)].map(([, name, value]) => [name, value]));
const block = (start: string) => {
  const from = css.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  return css.slice(from, css.indexOf("}", from));
};
const light = tokens(block(":root {"));
const dark = { ...light, ...tokens(block(':root[data-theme="dark"] {')) };
const system = { ...light, ...tokens(block(':root:not([data-theme="light"]) {')) };

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((value) => value / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};
/** color-mix(in srgb, over share%, under) */
const mix = (over: string, share: number, under: string) => channels(over).map((value, index) => value * share + channels(under)[index] * (1 - share));

describe.each([["light", light], ["dark", dark]])("%s theme", (_, color) => {
  it.each([
    ["fg", "bg"], ["fg", "surface"], ["muted", "bg"], ["muted", "surface"], ["accent", "bg"], ["accent", "surface"], ["accent-fg", "accent"],
    ["accent-strong", "accent-tint"], ["field-muted", "field"], ["field-muted", "field-deep"], ["sun-fg", "sun"],
  ])("%s is readable on %s", (text, area) => {
    expect(contrast(channels(color[text]), channels(color[area]))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps white readable on the blue areas", () => {
    for (const area of ["field", "field-deep"]) expect(contrast([255, 255, 255], channels(color[area])), area).toBeGreaterThanOrEqual(4.5);
  });

  it.each(STORY_TOPICS.map(({ slug }) => slug))("%s has a readable colour, tint and fill", (topic) => {
    const text = color[`topic-${topic}`];
    // The strongest tint its own text sits on is a calendar square's.
    for (const share of [0, 0.13]) {
      const area = mix(text, share, color.surface);
      expect(contrast(channels(text), area), `text on ${share}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(channels(color.fg), area), `title on ${share}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(channels(color.muted), mix(text, 0.09, color.surface)), "muted on a lead card").toBeGreaterThanOrEqual(4.5);
    const dim = css.match(new RegExp(`\\[data-topic="${topic}"\\] \\{([^}]*)\\}`))![1].includes("--t-fg");
    expect(contrast(dim ? channels(color["sun-fg"]) : [255, 255, 255], channels(color[`fill-${topic}`])), "fill").toBeGreaterThanOrEqual(4.5);
  });
});

it("is the same dark theme whether chosen or set by the system", () => {
  expect(system).toEqual(dark);
  expect(dark.bg).not.toBe(light.bg);
});
