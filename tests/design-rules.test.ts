import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SCALE = [14, 16, 18, 21, 24, 30, 36, 48, 60, 72];
const ADMIN = /app\/admin|AdminQueue|AiCurationQueue|DailyDigestEditor|NewsletterQueue|StoryQueue/;
/** Icon buttons with their own names, "from → to" in price changes, and the browser tab title. */
const MARKS_ALLOWED = ["components/ArchiveCalendar.tsx", "components/ModelChanges.tsx", "app/layout.tsx"];

const files = ["app", "components"]
  .flatMap((folder) => readdirSync(folder, { recursive: true, encoding: "utf8" }).map((name) => join(folder, name)))
  .filter((file) => file.endsWith(".tsx") && !ADMIN.test(file));

const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("design rules on public pages", () => {
  it("uses only the sizes in the type scale", () => {
    const strays = [...files, "app/globals.css"].flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:text-\[|font-size: )([\d.]+)px/g)]
        .filter(([, size]) => !SCALE.includes(Number(size)))
        .map(([text]) => `${file}: ${text}`),
    );
    expect(strays).toEqual([]);
  });

  it("adds no arrows to links and joins no facts with middle dots", () => {
    const marked = files.filter((file) => !MARKS_ALLOWED.includes(file) && /[→←↗·]|&[lr]arr;|&middot;/.test(withoutComments(readFileSync(file, "utf8"))));
    expect(marked).toEqual([]);
  });
});
