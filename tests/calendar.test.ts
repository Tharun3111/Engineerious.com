import { describe, expect, it } from "vitest";

import {
  activeDates, addDays, bestBetween, buildDays, catchUp, coverageBegan, daysBetween, freshness, fromFirstStory, isCalendarMonth, leadingBlanks, monthRange, newestPicks, noteFor,
  PICKS_PER_DAY, rankForRole, recentWeeks, shiftMonth, storiesOn,
} from "@/lib/calendar";
import { CALENDAR_FEEDS, calendarEvents, calendarLinks } from "@/lib/calendar-feeds";
import { buildIcs } from "@/lib/ics";
import { makeCalendar, makeCalendarStory as story } from "@/tests/calendar-fixtures";

const SITE = "https://x.dev";

describe("calendar dates", () => {
  it("count across months, years and a clock change", () => {
    expect([addDays("2026-12-31", 1), addDays("2027-03-01", -1), addDays("2028-02-28", 1)]).toEqual(["2027-01-01", "2027-02-28", "2028-02-29"]);
    expect(daysBetween("2026-12-20", "2027-01-03")).toBe(14);
    expect(daysBetween("2027-03-13", "2027-03-15")).toBe(2);
    expect([shiftMonth("2026-12", 1), shiftMonth("2027-01", -1)]).toEqual(["2027-01", "2026-12"]);
  });

  it.each(["2026-12-20", "2026-12-26", "2027-01-01"])("shows five whole weeks that include %s", (today) => {
    const { from, to } = recentWeeks(today);
    expect([leadingBlanks(from), daysBetween(from, to) + 1, from < today, today <= to, daysBetween(today, to) < 7]).toEqual([0, 35, true, true, true]);
  });

  it("covers a month and places its first day", () => {
    expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(leadingBlanks("2026-12-01")).toBe(2);
  });

  it("opens only months that have happened since the site began", () => {
    const open = (month: string) => isCalendarMonth(month, "2027-01-15");
    expect(["2026-12", "2027-01"].map(open)).toEqual([true, true]);
    expect(["2026-11", "2027-02", "2026-13", "2027-00", "2027-1", "2027-01-01", "", "<b>"].filter(open)).toEqual([]);
  });
});

describe("which story a role should know", () => {
  const first = (role: Parameters<typeof rankForRole>[1], ...stories: Parameters<typeof rankForRole>[0]) => rankForRole(stories, role, 1)[0].id;
  const day = "2026-12-24";

  it("puts the role's own topics first, unless other news is much bigger", () => {
    const tools = story(1, day, { topics: ["tools"], weight: 3 });
    const business = story(2, day, { topics: ["business"], weight: 3 });
    expect([first("engineer", tools, business), first("manager", tools, business)]).toEqual([1, 2]);
    expect(first("engineer", tools, { ...business, weight: 7 })).toBe(2);
  });

  it("prefers news to papers and adverts, and an explained story to a bare headline", () => {
    const plain = story(1, day);
    expect(first("curious", plain, story(2, day, { topics: ["research"] }))).toBe(1);
    expect(first("curious", plain, story(2, day, { title: "How Acme uses our product" }))).toBe(1);
    expect(first("curious", plain, story(2, day, { title: "How models fail", publishers: 2 }))).toBe(2);
    expect(first("curious", story(2, day), { ...plain, explained: true })).toBe(1);
  });

  it("puts the newer story first in a tie, and keeps to the limit", () => {
    expect(rankForRole([story(1, day), story(3, day), story(2, day)], "engineer", 2).map(({ id }) => id)).toEqual([3, 2]);
  });
});

describe("a calendar", () => {
  const range = { from: "2026-12-06", to: "2026-12-26" };
  const stories = [
    ...[1, 2, 3, 4].map((id) => story(id, "2026-12-15", { weight: id })),
    story(5, "2026-12-24", { weight: 9, notes: { engineers: "E", leaders: "L" } }),
  ];
  const calendar = makeCalendar(range, "2026-12-26", stories);

  it("has every day, and at most three stories on each", () => {
    expect(calendar.days).toHaveLength(21);
    expect(storiesOn(calendar, "2026-12-15", "engineer").map(({ id }) => id)).toEqual([4, 3, 2]);
    expect(PICKS_PER_DAY).toBe(3);
    expect(storiesOn(calendar, "2026-12-16", "engineer")).toEqual([]);
    expect(storiesOn(calendar, "2020-01-01", "engineer")).toEqual([]);
    expect(activeDates(calendar, "manager")).toEqual(["2026-12-15", "2026-12-24"]);
  });

  it("leaves out a story that was taken down after the days were picked", () => {
    expect(storiesOn({ ...calendar, stories: [] }, "2026-12-15", "engineer")).toEqual([]);
  });

  it("leads each day with an explained story when it has one", () => {
    const [day] = buildDays({ from: "2027-01-01", to: "2027-01-01" }, [story(1, "2027-01-01", { weight: 90 }), story(2, "2027-01-01", { weight: 1, explained: true }), story(3, "2027-01-01", { weight: 50 })]);
    expect(day.picks.engineer).toEqual([2, 1, 3]);
  });

  it("knows when it began, but only where the first month is on show", () => {
    const from = (date: string, stories = [story(1, "2026-12-10")]) => coverageBegan(buildDays({ from: date, to: "2027-01-02" }, stories));
    expect([from("2026-11-29"), from("2026-12-06"), from("2026-12-01", [])]).toEqual(["2026-12-10", null, null]);
  });

  it("says how its newest day relates to the reader's own date", () => {
    expect(freshness("2027-01-02", "2027-01-02")).toMatch(/^Today/);
    expect(freshness("2027-01-01", "2027-01-02")).toContain("Today's stories appear once the first one arrives");
    expect(freshness("2027-01-03", "2027-01-02")).toContain("midnight UTC");
  });

  it("lists every role's stories on the newest day with news", () => {
    const calendar = makeCalendar({ from: "2027-01-01", to: "2027-01-03" }, "2027-01-03", [story(1, "2027-01-01"), story(2, "2027-01-02"), story(3, "2027-01-02")]);
    expect(newestPicks(calendar)).toEqual([3, 2]);
    expect(newestPicks({ ...calendar, days: [] })).toEqual([]);
  });

  it("starts at the first week with a story", () => {
    expect(fromFirstStory(calendar).days[0].date).toBe("2026-12-13");
    const empty = { ...calendar, days: buildDays(range, []) };
    expect(fromFirstStory(empty).days).toHaveLength(21);
  });

  it("finds what mattered over a period, and the note for a role", () => {
    expect(catchUp(calendar, "engineer", 2, 5).map(({ id }) => id)).toEqual([5]);
    expect(catchUp(calendar, "engineer", 28, 2).map(({ id }) => id)).toEqual([5, 4]);
    expect(bestBetween(calendar, "engineer", { from: "2026-12-15", to: "2026-12-15" }, 5)).toHaveLength(3);
    const [five] = catchUp(calendar, "engineer", 2, 5);
    expect([noteFor(five, "engineer"), noteFor(five, "manager"), noteFor(five, "curious")]).toEqual(["E", "L", null]);
  });
});

describe("entries for a reader's own calendar", () => {
  // Saturday. The weeks before it hold two whole Friday-to-Thursday weeks.
  const calendar = makeCalendar(recentWeeks("2026-12-26"), "2026-12-26", [
    story(1, "2026-12-01", { weight: 5 }),
    story(2, "2026-12-18", { weight: 2 }),
    story(3, "2026-12-24", { weight: 4, title: "Big; news, today", notes: { engineers: "Why it matters." } }),
    story(4, "2026-12-26"),
  ]);
  const events = (rhythm: "daily" | "weekly") => calendarEvents(SITE, calendar, "engineer", rhythm);

  it("each cover the day before, never the future", () => {
    expect(events("daily").map(({ date }) => date)).toEqual(["2026-12-02", "2026-12-19", "2026-12-25"]);
    expect(calendarEvents(SITE, { ...calendar, today: "2026-12-24" }, "engineer", "daily").map(({ date }) => date)).toEqual(["2026-12-02", "2026-12-19"]);
    expect(events("daily")[2]).toEqual({
      uid: "2026-12-25-engineer-daily@engineerious.com", date: "2026-12-25", summary: "AI news: Big; news, today", url: `${SITE}/calendar#2026-12-24`,
      description: `The AI stories engineers should know from December 24, 2026.\n\n1. Big; news, today\nWhy it matters. (AI-generated)\n${SITE}/news/story-3-01234567\n\nSee the whole calendar: ${SITE}/calendar`,
    });
  });

  it("cover the week on Fridays, and only weeks the calendar holds in full", () => {
    const weekly = events("weekly");
    expect(weekly.map(({ date }) => date)).toEqual(["2026-12-04", "2026-12-25"]);
    expect(weekly[1]).toMatchObject({ summary: "The week in AI: Big; news, today", url: `${SITE}/calendar` });
    expect(weekly[1].description).toMatch(/^The week's biggest AI stories for engineers\.[^]*2\. Story 2/);
    const late = { ...calendar, days: calendar.days.filter(({ date }) => date >= "2026-12-19") };
    expect(calendarEvents(SITE, late, "engineer", "weekly")).toEqual([]);
  });

  it("have one feed per role and rhythm, and a link for each app", () => {
    expect(CALENDAR_FEEDS.map(({ file }) => file)).toHaveLength(8);
    const { url, apps } = calendarLinks(SITE, "tech-lead", "weekly");
    expect(url).toBe(`${SITE}/calendar/feeds/tech-lead-weekly.ics`);
    expect(apps.map(({ href }) => href)).toEqual([
      "https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fx.dev%2Fcalendar%2Ffeeds%2Ftech-lead-weekly.ics",
      "webcal://x.dev/calendar/feeds/tech-lead-weekly.ics",
      "https://outlook.live.com/calendar/0/addfromweb?url=https%3A%2F%2Fx.dev%2Fcalendar%2Ffeeds%2Ftech-lead-weekly.ics&name=Engineerious%20AI%20news",
    ]);
  });
});

describe("the calendar file", () => {
  const event = { uid: "a@x", date: "2026-12-25", summary: "S", description: "D", url: `${SITE}/calendar` };
  const file = (change: Partial<typeof event>) => buildIcs({ name: "N", description: "About", events: [{ ...event, ...change }] });

  it("is a valid all-day entry that leaves the reader free", () => {
    const lines = file({}).split("\r\n");
    expect([lines[0], lines.at(-2), lines.at(-1)]).toEqual(["BEGIN:VCALENDAR", "END:VCALENDAR", ""]);
    for (const line of ["UID:a@x", "DTSTAMP:20261225T000000Z", "DTSTART;VALUE=DATE:20261225", "TRANSP:TRANSPARENT"]) expect(lines).toContain(line);
  });

  it("cannot be broken by a headline", () => {
    const text = file({ summary: "a,b;c\\d\r\nEND:VEVENT\rX:1\u0000\u0007" });
    expect(text).toContain("SUMMARY:a\\,b\\;c\\\\d\\nEND:VEVENT\\nX:1  \r\n");
    expect(text.split("\r\n").filter((line) => line === "END:VEVENT")).toHaveLength(1);
    expect(text.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  });

  it("folds long lines by bytes without splitting a character", () => {
    const summary = "é漢🎉".repeat(40);
    const text = file({ summary });
    for (const line of text.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(text).not.toContain("\ufffd");
    expect(text.replaceAll("\r\n ", "")).toContain(`SUMMARY:${summary}\r\n`);
  });
});
