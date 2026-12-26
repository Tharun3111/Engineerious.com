import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { items, stories, storyExplanations } from "@/db/schema";
import { makeContent } from "@/tests/explanation-fixtures";

/** Runs in its own Postgres schema, so it cannot disturb seeded browser-test data. */
const SCHEMA = "calendar_tests";
const { databaseUrl } = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const url = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dcalendar_tests,public` : undefined;
  if (url) process.env.DATABASE_URL = url;
  delete process.env.VERCEL_ENV;
  return { databaseUrl: url };
});
vi.mock("next/cache", () => ({ unstable_cache: (read: () => unknown) => read }));
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb), shouldFailOnDatabaseError: vi.fn(() => false) };
});

import { storiesOn } from "@/lib/calendar";
import { getCalendar } from "@/lib/calendar-queries";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";

const RANGE = { from: "2026-12-20", to: "2026-12-26" };
const TODAY = "2026-12-26";

(databaseUrl ? describe : describe.skip)("the calendar on PostgreSQL", () => {
  let pool: Pool;
  let n = 0;

  async function add(title: string, at: string, { weight = 1, topics = [] as string[], hidden = false, removed = false, explained = false } = {}) {
    n += 1;
    const time = new Date(at);
    const [story] = await getDb().insert(stories).values({
      slug: `s-${n.toString(16).padStart(8, "0")}`, title, topics, publisherCount: 1, rankWeight: weight,
      firstPublishedAt: time, lastPublishedAt: time, hiddenAt: hidden ? time : null,
    }).returning({ id: stories.id });
    const [item] = await getDb().insert(items).values({
      type: "news", status: removed ? "rejected" : "pending", title, url: `https://site${n}.dev/a`, urlHash: n.toString(16).padStart(64, "0"),
      source: `Site ${n}`, sourceSlug: "site", sourceWeight: 2, firstSeen: time, publishedAt: time, storyId: story.id,
    }).returning({ id: items.id });
    if (explained) await getDb().insert(storyExplanations).values({ storyId: story.id, content: makeContent({ sourceIds: [item.id] }), inputHash: "x", model: "test" });
    return story.id;
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    await pool.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA};
      create table ${SCHEMA}.stories (like public.stories including all);
      create table ${SCHEMA}.items (like public.items including all);
      create table ${SCHEMA}.story_explanations (like public.story_explanations including all);`);
  });
  beforeEach(async () => {
    await pool.query(`truncate ${SCHEMA}.items, ${SCHEMA}.stories, ${SCHEMA}.story_explanations`);
    vi.mocked(shouldFailOnDatabaseError).mockReturnValue(false);
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await pool.query(`drop schema if exists ${SCHEMA} cascade`);
    await pool.end();
  });

  it("holds each day's top stories, from the first minute of the range to the last", async () => {
    await add("Before", "2026-12-19T23:59:59Z");
    const first = await add("First", "2026-12-20T00:00:00Z");
    const last = await add("Last", "2026-12-26T23:59:59Z");
    await add("After", "2026-12-27T00:00:00Z");
    await add("Hidden", "2026-12-22T10:00:00Z", { hidden: true });
    await add("Source removed", "2026-12-22T10:00:00Z", { removed: true });
    const { calendar, error } = await getCalendar(RANGE, TODAY);
    expect([error, calendar.today, calendar.days.length]).toEqual([null, TODAY, 7]);
    expect(calendar.stories.map(({ id }) => id).sort()).toEqual([first, last].sort());
    expect(storiesOn(calendar, "2026-12-26", "curious")[0]).toMatchObject({ id: last, title: "Last", date: "2026-12-26", publishers: 1, explained: false, notes: {} });
  });

  it("sends a note only to the readers who are shown that story first", async () => {
    const policy = await add("Policy", "2026-12-23T10:00:00Z", { topics: ["policy"], explained: true });
    const tools = await add("Tools", "2026-12-23T11:00:00Z", { topics: ["tools"], explained: true });
    const { calendar } = await getCalendar(RANGE, TODAY);
    const notes = Object.fromEntries(calendar.stories.map((story) => [story.id, story.notes]));
    const content = makeContent();
    expect(storiesOn(calendar, "2026-12-23", "engineer")[0].id).toBe(tools);
    expect(storiesOn(calendar, "2026-12-23", "manager")[0].id).toBe(policy);
    expect(notes[tools].engineers).toBe(content.engineers);
    expect(notes[policy].leaders).toBe(content.leaders);
    expect(notes[policy].engineers).toBeUndefined();
  });

  it("is empty, not broken, before the first story", async () => {
    expect(await getCalendar(RANGE, TODAY)).toMatchObject({ error: null, calendar: { stories: [] } });
  });

  it("reports an outage, and on a deployment keeps the last good page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(getDb).mockImplementation(() => { throw new Error("down"); });
    const { calendar, error } = await getCalendar(RANGE, TODAY);
    expect([error, calendar.days.length, calendar.stories]).toEqual(["down", 7, []]);
    vi.mocked(shouldFailOnDatabaseError).mockReturnValue(true);
    await expect(getCalendar(RANGE, TODAY)).rejects.toThrow("down");
  });
});
