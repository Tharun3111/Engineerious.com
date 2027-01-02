import { describe, expect, it } from "vitest";

import { buildDailySitemapEntries } from "@/app/sitemap";
import { parsePublishedDailyBrief } from "@/lib/daily-brief";
import { describeIssue, type IssueSummary } from "@/lib/daily-issues";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { makeEdition, makeEntry } from "@/tests/explanation-fixtures";

function publicBrief(date: string, publishedAt: string): IssueSummary {
  const brief = parsePublishedDailyBrief(
    makeDailyBrief({
      date,
      title: `Reviewed Daily ${date}`,
    }),
  );
  return describeIssue({ kind: "reviewed", date, entry: { digestId: Number(date.slice(-2)), date, publishedAt: new Date(publishedAt), reviewed: true, brief } });
}

describe("Daily sitemap entries", () => {
  it("omits the thin Daily landing page when no validated snapshot exists", () => {
    expect(buildDailySitemapEntries("https://engineerious.com", [])).toEqual([]);
  });

  it("lists automatic editions only when enough stories are explained", () => {
    const issue = (date: string, explained: number) => describeIssue({
      kind: "automatic", date, edition: makeEdition({ date, stories: [1, 2, 3].map((id) => makeEntry(id, id <= explained)) }),
    });
    expect(buildDailySitemapEntries("https://x.dev", [issue("2026-12-24", 2), issue("2026-12-23", 3)]).map((entry) => entry.url)).toEqual([
      "https://x.dev/daily", "https://x.dev/daily/2026-12-23",
    ]);
    expect(buildDailySitemapEntries("https://x.dev", [issue("2026-12-24", 2)])).toEqual([]);
  });

  it("includes the landing page and published dates with their real publication timestamps", () => {
    const latest = publicBrief("2026-08-25", "2026-08-25T16:15:00.000Z");
    const previous = publicBrief("2026-08-24", "2026-08-25T01:30:00.000Z");
    const entries = buildDailySitemapEntries("https://engineerious.com", [latest, previous]);

    expect(entries.map((entry) => entry.url)).toEqual([
      "https://engineerious.com/daily",
      "https://engineerious.com/daily/2026-08-25",
      "https://engineerious.com/daily/2026-08-24",
    ]);
    expect(entries[0].lastModified).toBe(latest.publishedAt);
    expect(entries[1].lastModified).toBe(latest.publishedAt);
    expect(entries[2].lastModified).toBe(previous.publishedAt);
    expect(entries.every((entry) => entry.lastModified instanceof Date)).toBe(true);
  });
});
