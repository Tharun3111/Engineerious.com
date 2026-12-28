import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CARD_INK, PAPER_COLOURS } from "@/lib/share-card";
import { STORY_TOPICS } from "@/lib/story-topics";

/** Every pair of colours that text is set in must be readable in both themes (WCAG AA, 4.5 to 1). */
const css = readFileSync(join(process.cwd(), "app", "globals.css"), "utf8");
const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/g)].map(([, name, value]) => [name, value]));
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
const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(channels(a)), luminance(channels(b))].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};
const PAPERS = [...STORY_TOPICS.map(({ slug }) => slug), "plain"] as const;

describe.each([["light", light], ["dark", dark]])("%s theme", (_, color) => {
  it.each([
    ["fg", "bg"], ["fg", "surface"], ["fg", "surface-2"], ["muted", "bg"], ["muted", "surface"], ["muted", "surface-2"],
    ["accent-fg", "accent"], ["accent-fg", "accent-strong"], ["accent-strong", "accent-tint"],
    ["positive", "positive-tint"], ["positive", "surface"], ["negative", "surface"], ["alarm", "surface"], ["alarm", "bg"],
  ])("%s is readable on %s", (text, area) => {
    expect(contrast(color[text], color[area])).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps white readable on the binding", () => expect(contrast("#ffffff", color.bind)).toBeGreaterThanOrEqual(4.5));

  // WCAG 1.4.11: the edge of a control needs 3 to 1.
  it.each(["bg", "surface"])("shows the edge of a control on %s", (area) => expect(contrast(color["border-input"], color[area])).toBeGreaterThanOrEqual(3));
});

describe.each(PAPERS)("%s paper", (paper) => {
  it("carries ink that can be read", () => expect(contrast(light.ink, light[`paper-${paper}`])).toBeGreaterThanOrEqual(4.5));
  it("is the same in both themes, since a topic keeps its colour", () => expect(dark[`paper-${paper}`]).toBe(light[`paper-${paper}`]));
});

/** Lists are printed on a pale tint: a share of the paper mixed into the surface (color-mix in srgb). */
describe.each([["light", light, block(":root {")], ["dark", dark, block(':root[data-theme="dark"] {')], ["system dark", system, block(':root:not([data-theme="light"]) {')]] as const)("%s tints", (_, color, source) => {
  const share = Number(/--tint: (\d+)%/.exec(source)![1]) / 100;
  const tint = (paper: string) => {
    const [over, under] = [channels(light[`paper-${paper}`]), channels(color.surface)];
    return `#${over.map((value, at) => Math.round(value * share + under[at] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
  };
  it.each(PAPERS)("text can be read on a tint of %s", (paper) => {
    for (const text of ["fg", "muted"]) expect(contrast(color[text], tint(paper)), text).toBeGreaterThanOrEqual(4.5);
  });
});

it("draws share pictures in the site's own colours", () => {
  for (const [paper, colour] of Object.entries(PAPER_COLOURS)) expect(colour, paper).toBe(light[`paper-${paper}`]);
  expect(CARD_INK).toBe(light.ink);
});

it("is the same dark theme whether chosen or set by the system", () => {
  expect(system).toEqual(dark);
  expect(dark.bg).not.toBe(light.bg);
});
