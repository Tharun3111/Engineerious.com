import { beforeEach, describe, expect, it, vi } from "vitest";

import { parsePublishedDailyBrief } from "@/lib/daily-brief";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { makeEdition } from "@/tests/explanation-fixtures";

const m = vi.hoisted(() => ({ latest: vi.fn(), byDate: vi.fn(), archive: vi.fn(), edition: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/daily-queries", () => ({ getLatestDailyBrief: m.latest, getDailyBriefByDate: m.byDate, getDailyBriefArchive: m.archive }));
vi.mock("@/lib/explanation-queries", () => ({ getEdition: m.edition, getEditionList: m.list }));

import { getIssue, getIssueArchive, getLatestIssue } from "@/lib/daily-issues";

const reviewed = (date: string) => ({ digestId: 1, date, reviewed: true, publishedAt: new Date(`${date}T16:00:00Z`), brief: parsePublishedDailyBrief(makeDailyBrief({ date })) });
const listed = (date: string) => ({ date, createdAt: `${date}T10:00:00.000Z`, storyCount: 5, explainedCount: 3, headlines: ["A", "B", "C"] });
const picked = async () => { const { issue, error } = await getLatestIssue(); return [issue?.kind, issue?.date, error]; };

beforeEach(() => {
  m.latest.mockResolvedValue({ brief: null, error: null });
  m.byDate.mockResolvedValue({ brief: null, error: null });
  m.archive.mockResolvedValue({ briefs: [], error: null });
  m.edition.mockImplementation(async (date: string) => ({ edition: makeEdition({ date }), error: null }));
  m.list.mockResolvedValue({ editions: [], error: null });
});

describe("one issue per day", () => {
  it("prefers the newest date, and the reviewed brief on a tie", async () => {
    expect(await picked()).toEqual([undefined, undefined, null]);
    m.list.mockResolvedValue({ editions: [listed("2026-12-24")], error: null });
    expect(await picked()).toEqual(["automatic", "2026-12-24", null]);
    m.latest.mockResolvedValue({ brief: reviewed("2026-12-23"), error: null });
    expect(await picked()).toEqual(["automatic", "2026-12-24", null]);
    m.latest.mockResolvedValue({ brief: reviewed("2026-12-24"), error: null });
    expect(await picked()).toEqual(["reviewed", "2026-12-24", null]);
  });

  it("falls back when the newest edition was hidden a moment ago", async () => {
    m.list.mockResolvedValue({ editions: [listed("2026-12-24")], error: null });
    m.edition.mockResolvedValue({ edition: null, error: null });
    m.latest.mockResolvedValue({ brief: reviewed("2026-12-20"), error: null });
    expect(await picked()).toEqual(["reviewed", "2026-12-20", null]);
  });

  it("reports an outage only when there is nothing to show", async () => {
    m.list.mockResolvedValue({ editions: [], error: "list down" });
    expect(await picked()).toEqual([undefined, undefined, "list down"]);
    m.latest.mockResolvedValue({ brief: null, error: "briefs down" });
    expect(await picked()).toEqual([undefined, undefined, "briefs down"]);
    m.list.mockResolvedValue({ editions: [listed("2026-12-24")], error: null });
    expect(await picked()).toEqual(["automatic", "2026-12-24", null]);
    m.edition.mockResolvedValue({ edition: null, error: "edition down" });
    m.byDate.mockResolvedValue({ brief: null, error: null });
    expect(await getIssue("2026-12-24")).toEqual({ issue: null, error: "edition down" });
  });

  it("finds a date in either place", async () => {
    expect((await getIssue("2026-12-24")).issue).toMatchObject({ kind: "automatic", date: "2026-12-24" });
    m.byDate.mockResolvedValue({ brief: reviewed("2026-12-24"), error: null });
    expect((await getIssue("2026-12-24")).issue).toMatchObject({ kind: "reviewed" });
    m.byDate.mockResolvedValue({ brief: { ...reviewed("2026-12-24"), reviewed: false }, error: null });
    expect((await getIssue("2026-12-24")).issue).toMatchObject({ kind: "written" });
  });

  it("merges the archive by date, newest first, up to its limit", async () => {
    m.list.mockResolvedValue({ editions: [listed("2026-12-24"), listed("2026-12-23")], error: null });
    m.archive.mockResolvedValue({ briefs: [reviewed("2026-12-23"), reviewed("2026-08-25")], error: "1 bad row" });
    const { issues, error } = await getIssueArchive();
    expect(issues.map((issue) => [issue.date, issue.kind])).toEqual([["2026-12-24", "automatic"], ["2026-12-23", "reviewed"], ["2026-08-25", "reviewed"]]);
    expect(issues[0]).toMatchObject({ title: "AI news for December 24, 2026", description: "A; B; C", indexable: true });
    expect(error).toBe("1 bad row");
    expect((await getIssueArchive(1)).issues).toHaveLength(1);
  });
});
