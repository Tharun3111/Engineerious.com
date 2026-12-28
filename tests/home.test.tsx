import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ calendar: vi.fn(), issue: vi.fn(), stories: vi.fn(), posts: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/calendar-queries", () => ({ getCalendar: m.calendar }));
vi.mock("@/lib/content/blog", () => ({ getPublishedWritingPosts: m.posts }));
vi.mock("@/lib/curated-ai-queries", () => ({ getCuratedAiSignals: async () => ({ signals: [], error: null }) }));
vi.mock("@/lib/daily-issues", async (original) => ({ ...(await original<typeof import("@/lib/daily-issues")>()), getLatestIssue: m.issue }));
vi.mock("@/lib/model-queries", () => ({ getModels: async () => ({ models: [], error: null }) }));
vi.mock("@/lib/paper-queries", () => ({ getPapers: async () => ({ papers: [], error: null }) }));
vi.mock("@/lib/repo-queries", () => ({ getRepos: async () => ({ repos: [], checkedAt: null, error: null }) }));
vi.mock("@/lib/story-queries", () => ({ getStories: m.stories }));

import * as blog from "@/app/blog/page";
import HomePage from "@/app/page";
import type { DateRange } from "@/lib/calendar";
import { isoDate } from "@/lib/time";
import { makeCalendar, makeCalendarStory } from "@/tests/calendar-fixtures";
import { makeEdition, makeEntry, makeStory } from "@/tests/explanation-fixtures";

const today = isoDate(new Date());
const count = (page: string, id: number) => page.split(`>Story ${id}</a>`).length - 1;
const home = async () => renderToStaticMarkup(await HomePage());
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
const top = (ids: number[], error: string | null = null) => m.stories.mockResolvedValue({ stories: ids.map((id) => makeStory(id)), hasMore: false, error });

beforeEach(() => {
  m.posts.mockResolvedValue([]);
  m.calendar.mockImplementation(async (range: DateRange) => ({ calendar: makeCalendar(range, today, [makeCalendarStory(1, today), makeCalendarStory(2, today)]), error: null }));
  m.issue.mockResolvedValue({ issue: { kind: "automatic", date: today, edition: makeEdition({ stories: [1, 3, 4, 5, 6].map((id) => makeEntry(id)) }) }, error: null });
  top(numbers(1, 14));
});

describe("home page", () => {
  it("shows each story once: under the calendar, in the list, or in the daily brief", async () => {
    const page = await home();
    // 1 and 2 are on the calendar, 3 to 5 in the brief, and the next six fill the list.
    for (const id of numbers(1, 11)) expect(count(page, id), `Story ${id}`).toBe(1);
    expect(count(page, 12)).toBe(0);
    expect(page.indexOf("More top stories")).toBeLessThan(page.indexOf("Read this edition"));
  });

  it("leaves the list out when every story is shown elsewhere, but not when there are none or they failed", async () => {
    top([1, 2, 3]);
    expect(await home()).not.toContain("More top stories");
    top([]);
    expect(await home()).toContain("No stories yet.");
    top([], "down");
    expect(await home()).toMatch(/data-feed-state="error"/);
  });
});

it("keeps the Writing page out of search until something is published", async () => {
  expect((await blog.generateMetadata()).robots).toEqual({ index: false, follow: true });
  m.posts.mockResolvedValue([{}]);
  expect((await blog.generateMetadata()).robots).toBeUndefined();
});
