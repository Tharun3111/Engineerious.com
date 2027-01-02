import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DailyHomeModule } from "@/app/page";
import { parsePublishedDailyBrief } from "@/lib/daily-brief";
import type { IssueResult } from "@/lib/daily-issues";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { makeEdition, makeEntry } from "@/tests/explanation-fixtures";

const render = (result: IssueResult) => renderToStaticMarkup(createElement(DailyHomeModule, { result, preview: result.issue?.kind === "automatic" ? result.issue.edition.stories : [] }));
const automatic = (stories: ReturnType<typeof makeEntry>[]): IssueResult => ({
  issue: { kind: "automatic", date: "2026-12-24", edition: makeEdition({ stories }) }, error: null,
});

describe("homepage Daily preview", () => {
  it("renders a reviewed brief with its date, summary, and human take", () => {
    const brief = parsePublishedDailyBrief(makeDailyBrief());
    const html = render({
      issue: { kind: "reviewed", date: brief.date, entry: { digestId: 42, date: brief.date, publishedAt: new Date("2026-08-25T16:00:00.000Z"), reviewed: true, brief } },
      error: null,
    });
    expect(html).toContain('data-feed-state="published"');
    expect(html).toContain('dateTime="2026-08-25"');
    expect(html).toContain("Human approved");
    expect(html).toContain("A reviewed day in AI engineering");
    expect(html).toContain("The biggest verified change");
    expect(html).toContain("testable change rather than the headline");
    expect(html).toContain('href="/daily/2026-08-25"');
  });

  it("labels a brief that AI wrote, and shows no editor's take", () => {
    const brief = makeDailyBrief({ myTake: "" });
    const html = render({
      issue: { kind: "written", date: brief.date, entry: { digestId: 42, date: brief.date, publishedAt: new Date("2026-08-25T16:00:00.000Z"), reviewed: false, brief } },
      error: null,
    });
    expect(html).toContain("AI-generated");
    expect(html).toContain("No person checked it first.");
    expect(html).toContain("Read the full brief");
    expect(html).not.toMatch(/Human approved|Human perspective|reviewed brief/);
  });

  it("labels an automatic edition and never calls it approved", () => {
    const html = render(automatic([makeEntry(1, false), makeEntry(2), makeEntry(3)]));
    expect(html).toContain("AI news for December 24, 2026");
    expect(html).toContain("AI-generated");
    expect(html).toMatch(/Story 2<\/a><\/h3><p[^>]*>Smaller firms/);
    expect(html).not.toContain("Human approved");
  });

  it("does not label a list of headlines as AI writing", () => {
    const html = render(automatic([makeEntry(1, false), makeEntry(2, false), makeEntry(3, false)]));
    expect(html).toContain("3 stories, about 1 minute to read");
    expect(html).not.toContain("AI-generated");
  });

  it("still links to an edition whose stories are all shown higher up", () => {
    const html = renderToStaticMarkup(createElement(DailyHomeModule, { result: automatic([makeEntry(1)]), preview: [] }));
    expect(html).toContain('href="/daily/2026-12-24"');
    expect(html).not.toContain("<ol");
  });

  it("separates nothing yet from an outage", () => {
    const empty = render({ issue: null, error: null });
    expect(empty).toContain('data-feed-state="empty"');
    expect(empty).toContain("not out yet");
    const down = render({ issue: null, error: "secret detail" });
    expect(down).toContain('data-feed-state="unavailable"');
    expect(down).not.toContain("secret detail");
  });
});
