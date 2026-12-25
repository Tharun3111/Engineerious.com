import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { items, stories, type NewItem } from "@/db/schema";

/** Runs in its own Postgres schema, so it cannot disturb seeded browser-test data. */
const SCHEMA = "story_tests";
const { databaseUrl, unstableCache } = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const url = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dstory_tests,public` : undefined;
  if (url) process.env.DATABASE_URL = url;
  delete process.env.VERCEL_ENV;
  return { databaseUrl: url, unstableCache: vi.fn((fn: () => unknown, ...rest: unknown[]) => (void rest, fn)) };
});
vi.mock("next/cache", () => ({ unstable_cache: unstableCache }));
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb), shouldFailOnDatabaseError: vi.fn(() => false) };
});

import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { buildStories, refreshStory } from "@/lib/story-build";
import { getAdminStories, getStories, getStory, getStorySitemap, getTopStories } from "@/lib/story-queries";
import { eq, sql } from "drizzle-orm";

const NOW = new Date();
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

let n = 0;
function row(title: string, hours: number, overrides: Partial<NewItem> = {}): NewItem {
  n += 1;
  return {
    type: "news", status: "pending", title, url: `https://site${n}.dev/${n}`, urlHash: n.toString(16).padStart(8, "0").padEnd(64, "0"),
    source: `Site ${n}`, sourceSlug: "site", sourceWeight: 2, firstSeen: NOW, publishedAt: ago(hours), ...overrides,
  };
}
const add = async (...rows: NewItem[]) => getDb().insert(items).values(rows).returning({ id: items.id });
const allStories = () => getDb().select().from(stories).orderBy(stories.id);

(databaseUrl ? describe : describe.skip)("stories on PostgreSQL", () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    await pool.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA};
      create table ${SCHEMA}.stories (like public.stories including all);
      create table ${SCHEMA}.items (like public.items including all);`);
  });
  beforeEach(async () => {
    await pool.query(`truncate ${SCHEMA}.items, ${SCHEMA}.stories`);
    vi.mocked(shouldFailOnDatabaseError).mockReturnValue(false);
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await pool.query(`drop schema if exists ${SCHEMA} cascade`);
    await pool.end();
  });

  it("does nothing on an empty database", async () => {
    expect(await buildStories(getDb(), NOW)).toEqual({ considered: 0, relevant: 0, stories: 0, created: 0 });
    expect(await getStories()).toEqual({ stories: [], hasMore: false, error: null });
  });

  it("groups AI news only, and a second run changes nothing", async () => {
    await add(
      row("OpenAI halts AI experiment after agents begin pursuing own goals", 5),
      row("OpenAI Halts Experimental AI After Agents Pursue Own Goals", 4),
      row("GLM-5.4 Weights Released", 3),
      row("Stop eating Lady Gaga's Oreos", 2),
      row("Rejected AI story", 2, { status: "rejected" }),
      row("AI story from last month", 24 * 15),
      row("AI model on the hub", 1, { type: "model" }),
    );
    expect(await buildStories(getDb(), NOW)).toEqual({ considered: 4, relevant: 3, stories: 2, created: 2 });
    const before = await allStories();
    expect(before.map((story) => story.publisherCount)).toEqual([2, 1]);
    expect(await buildStories(getDb(), NOW)).toMatchObject({ relevant: 0, stories: 2, created: 0 });
    expect(await allStories()).toEqual(before);
  });

  it("keeps the permalink when better coverage changes the title", async () => {
    await add(row("Quokka 7 robots model from Fixture Lab leaks", 6));
    await buildStories(getDb(), NOW);
    const [first] = await allStories();
    await add(row("Fixture Lab presents Quokka 7 robots model", 1, { sourceWeight: 5 }));
    await buildStories(getDb(), NOW);
    const [after, ...others] = await allStories();
    expect(others).toEqual([]);
    expect(after).toMatchObject({ id: first.id, slug: first.slug, title: "Fixture Lab presents Quokka 7 robots model", publisherCount: 2 });
  });

  it("survives overlapping runs and a run that stopped halfway", async () => {
    await add(row("OpenAI ships robots chips", 5), row("GLM-5.4 Weights Released", 3));
    await Promise.all([buildStories(getDb(), NOW), buildStories(getDb(), NOW)]);
    expect(await allStories()).toHaveLength(2);

    await getDb().update(items).set({ storyId: null });
    await buildStories(getDb(), NOW);
    expect(await allStories()).toHaveLength(2);
    expect((await getStories()).stories).toHaveLength(2);
  });

  it("does not add coverage to a story whose reports were all rejected", async () => {
    await add(row("GLM-5.4 Weights Released", 5));
    await buildStories(getDb(), NOW);
    await getDb().update(items).set({ status: "rejected" });
    await add(row("GLM-5.4 Weights Released today", 1));
    expect(await buildStories(getDb(), NOW)).toMatchObject({ created: 1 });
    expect((await getStories()).stories.map((story) => story.title)).toEqual(["GLM-5.4 Weights Released today"]);
  });

  it("stays hidden after new coverage arrives, and can be restored", async () => {
    await add(row("GLM-5.4 Weights Released", 5), row("Claude refuses math", 4));
    await buildStories(getDb(), NOW);
    const [glm] = await allStories();
    await getDb().update(stories).set({ hiddenAt: NOW }).where(eq(stories.id, glm.id));
    await add(row("GLM-5.4 Weights Released early", 1));
    await buildStories(getDb(), NOW);

    expect((await getStories()).stories.map((story) => story.title)).toEqual(["Claude refuses math"]);
    expect(await getStory(glm.slug)).toEqual({ story: null, error: null });
    expect(await getStorySitemap()).toEqual([]);
    expect((await getAdminStories()).stories.find((story) => story.id === glm.id)?.hidden).toBe(true);

    await getDb().update(stories).set({ hiddenAt: null });
    expect((await getStory(glm.slug)).story?.coverage).toHaveLength(2);
    expect(await getStorySitemap()).toEqual([{ slug: glm.slug, lastPublishedAt: ago(1).toISOString() }]);
  });

  it("ranks broad coverage above a fresher single link, and sorts by time on request", async () => {
    await add(
      row("Nvidia credit rating cut by S&P", 18), row("S&P downgrades Nvidia rating", 17),
      row("GLM-5.4 Weights Released", 2, { points: 5_000, sourceWeight: 1, sourceSlug: "hn-algolia" }),
    );
    await buildStories(getDb(), NOW);
    const titles = async (query?: Parameters<typeof getStories>[0]) => (await getStories(query)).stories.map((story) => story.publisherCount);
    expect(await titles()).toEqual([2, 1]);
    expect(await titles({ sort: "new" })).toEqual([1, 2]);
  });

  it("filters by topic and pages without gaps or repeats", async () => {
    const words = ["maple", "cobalt", "harbor", "violet", "copper"];
    await add(...words.map((word, i) => row(`${word} AI agents number${i}`, 5)), row("Nvidia chips", 5));
    await buildStories(getDb(), NOW);
    const page = (offset: number) => getStories({ topic: "agents", limit: 2, offset });
    const pages = [await page(0), await page(2), await page(4)];
    expect(pages.map((result) => result.hasMore)).toEqual([true, true, false]);
    expect(new Set(pages.flatMap((result) => result.stories.map((story) => story.id))).size).toBe(5);
    expect((await getStories({ topic: "policy" })).stories).toEqual([]);
    expect((await getStories({ limit: 0 })).stories).toHaveLength(1);
    const { entries } = await getTopStories({ limit: 3 });
    expect(entries.map(({ story }) => story.id)).toEqual((await getStories({ limit: 3 })).stories.map(({ id }) => id));
    expect(entries.every(({ rankWeight }) => rankWeight > 0)).toBe(true);
    expect((await getStories({ limit: 9_999 })).stories).toHaveLength(6);
  });

  it("recomputes a story once a report is rejected", async () => {
    await add(row("Nvidia credit rating cut by S&P", 18), row("S&P downgrades Nvidia rating over lawsuit", 17));
    await buildStories(getDb(), NOW);
    const [before] = await allStories();
    expect(before.publisherCount).toBe(2);
    expect(before.topics).toContain("policy");
    await getDb().update(items).set({ status: "rejected" }).where(sql`${items.title} like '%lawsuit'`);
    await refreshStory(getDb(), before.id);
    const [after] = await allStories();
    expect(after).toMatchObject({ slug: before.slug, publisherCount: 1 });
    expect(after.topics).not.toContain("policy");
    expect(after.rankWeight).toBeLessThan(before.rankWeight);

    await getDb().update(items).set({ status: "rejected" });
    await refreshStory(getDb(), before.id);
    expect(await allStories()).toEqual([after]);
    expect((await getStories()).stories).toEqual([]);
  });

  it("lets an admin find any story, hidden or old, by headline or link", async () => {
    await add(...Array.from({ length: 45 }, (_, i) => row(`AI word${i}alpha word${i}beta`, 5)), row("Claude 100%_sure refuses math", 200));
    await buildStories(getDb(), NOW);
    const target = (await allStories()).find((story) => story.title.startsWith("Claude"))!;
    await getDb().update(stories).set({ lastPublishedAt: ago(24 * 40) }).where(eq(stories.id, target.id));
    const find = async (search?: string) => (await getAdminStories(search)).stories.map((story) => story.slug);
    expect(await find()).toHaveLength(40);
    expect(await find()).not.toContain(target.slug);
    for (const search of ["  claude ", "100%_sure", `https://x.dev/news/${target.slug}?a=1#b`]) expect(await find(search), search).toEqual([target.slug]);
    expect(await find("100%x")).toEqual([]);
    await getDb().update(stories).set({ hiddenAt: NOW }).where(eq(stories.id, target.id));
    expect((await find())[0]).toBe(target.slug);
    expect(await find()).toHaveLength(41);
  });

  it("serves every topic, order and page from one cached read", async () => {
    await add(row("OpenAI ships GPT-6 agents", 30), row("Nvidia chips lawsuit", 2));
    await buildStories(getDb(), NOW);
    const { stories: [first] } = await getStories({ sort: "new" });
    const keys = () => new Set(unstableCache.mock.calls.map(([, key]) => String(key)));
    unstableCache.mockClear();
    await Promise.all([getStories(), getStories({ topic: "agents", offset: 24 }), getStories({ sort: "new" }), getStorySitemap(), getStory(first.slug)]);
    expect(keys()).toEqual(new Set(["stories,index"]));
    await getStory("unknown-01234567");
    expect(keys()).toEqual(new Set(["stories,index", "story,unknown-01234567"]));
  });

  it("still opens a story too old for the feed", async () => {
    await add(row("OpenAI ships GPT-6", 5));
    await buildStories(getDb(), NOW);
    await getDb().update(stories).set({ lastPublishedAt: ago(24 * 40) });
    const [old] = await allStories();
    expect((await getStories()).stories).toEqual([]);
    expect((await getStory(old.slug)).story?.slug).toBe(old.slug);
  });

  it("skips a story whose only link is unsafe", async () => {
    await add(row("OpenAI ships GPT-6", 1));
    await buildStories(getDb(), NOW);
    await getDb().update(items).set({ url: "javascript:alert(1)" });
    expect(await getStories()).toEqual({ stories: [], hasMore: false, error: null });
  });

  it("stores more than one batch", async () => {
    await add(...Array.from({ length: 205 }, (_, i) => row(`AI word${i}alpha word${i}beta`, 5)));
    expect(await buildStories(getDb(), NOW)).toMatchObject({ created: 205 });
    const loose = await getDb().select({ count: sql<number>`count(*)::int` }).from(items).where(sql`story_id is null`);
    expect(loose[0].count).toBe(0);
  });

  it("reports an outage on requests and fails cached pages and builds", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(getDb).mockImplementation(() => { throw new Error("down"); });
    expect(await getStories()).toEqual({ stories: [], hasMore: false, error: "down" });
    vi.mocked(getDb).mockImplementationOnce(() => { throw new Error("down"); });
    expect(await getTopStories({ limit: 5, keepLastGood: true })).toEqual({ entries: [], error: "down" });
    expect(await getStory("x")).toEqual({ story: null, error: "down" });
    expect(await getStorySitemap()).toEqual([]);
    expect(await getAdminStories()).toEqual({ stories: [], error: "down" });
    vi.mocked(getDb).mockImplementation(() => { throw "text"; });
    expect((await getAdminStories()).error).toBe("text");

    vi.mocked(shouldFailOnDatabaseError).mockReturnValue(true);
    // Cached pages keep their last good copy; pages built per request show the error state.
    for (const run of [() => getStories({ keepLastGood: true }), () => getTopStories({ limit: 5, keepLastGood: true }), () => getStorySitemap()]) await expect(run()).rejects.toBe("text");
    expect((await getStories()).error).toBe("text");
    expect((await getTopStories({ limit: 5 })).error).toBe("text");
    expect((await getStory("x")).error).toBe("text");
    vi.mocked(getDb).mockReset();
  });
});
