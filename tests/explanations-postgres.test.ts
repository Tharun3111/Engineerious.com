import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { aiSpend, dailyEditions, items, stories, storyExplanations, storyReports } from "@/db/schema";
import { makeContent } from "@/tests/explanation-fixtures";

/** Runs in its own Postgres schema, so it cannot disturb seeded browser-test data. */
const SCHEMA = "explain_tests";
const m = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const url = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dexplain_tests,public` : undefined;
  if (url) process.env.DATABASE_URL = url;
  delete process.env.VERCEL_ENV;
  return { url, draft: vi.fn(), worst: vi.fn(), throwOnError: vi.fn(() => false) };
});
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb), shouldFailOnDatabaseError: m.throwOnError };
});
vi.mock("@/lib/explain-model", async (original) => ({
  ...(await original<typeof import("@/lib/explain-model")>()), draftExplanation: m.draft, worstCaseMicroUsd: m.worst,
}));

vi.mock("@/lib/public-rate-limit", () => ({ enforcePublicMutationRateLimit: async () => ({ status: "allowed" }) }));

import { POST as report } from "@/app/api/report/route";
import { getDb } from "@/lib/db";
import { buildEdition } from "@/lib/edition-build";
import { env as realEnv } from "@/lib/env";
import { explainStories, explanationsEnabled, setExplanationsEnabled, toReports } from "@/lib/explain";
import { ExplainSetupError } from "@/lib/explain-model";
import { NOT_ENOUGH } from "@/lib/explain-rules";
import { getEdition, getEditionList, getExplanation, getOpenReports } from "@/lib/explanation-queries";
import type { StoryItem } from "@/lib/stories";
import { getAdminStories, readStoriesById } from "@/lib/story-queries";

const env = realEnv as { -readonly [K in keyof typeof realEnv]: (typeof realEnv)[K] };
const NOW = new Date();
const TODAY = NOW.toISOString().slice(0, 10);
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
const dayBefore = (days: number) => ago(days * 24).toISOString().slice(0, 10);
const TEXT = "Acme released an open model that controls warehouse robots, and says smaller firms can now run it on their own machines without a contract.";

let n = 0;
/** A story with one report per entry in `texts`. Returns the story id and its item ids. */
async function addStory({ hours = 2, weight = 3, texts = [TEXT] as (string | null)[], hidden = false, sourceSlug = "site" } = {}) {
  n += 1;
  const [{ id }] = await getDb().insert(stories).values({
    slug: `story-${n}`, title: `Story ${n}`, topics: [], publisherCount: texts.length, rankWeight: weight,
    firstPublishedAt: ago(hours), lastPublishedAt: ago(hours), hiddenAt: hidden ? NOW : null,
  }).returning({ id: stories.id });
  const added = await getDb().insert(items).values(texts.map((summary, i) => ({
    type: "news" as const, title: `Story ${n} report ${i}`, url: `https://s${n}-${i}.dev/a`, urlHash: `${n}-${i}`.padEnd(64, "0"), summary,
    source: `Site ${i}`, sourceSlug, sourceWeight: 2, firstSeen: NOW, publishedAt: ago(hours), storyId: id,
  }))).returning({ id: items.id });
  return { id, slug: `story-${n}`, title: `Story ${n}`, itemIds: added.map((item) => item.id) };
}
const explain = (storyId: number, sourceIds: number[], overrides: Partial<typeof storyExplanations.$inferInsert> = {}) =>
  getDb().insert(storyExplanations).values({ storyId, content: makeContent({ sourceIds }), inputHash: "h", model: "m", ...overrides });
async function addExplained(options: Parameters<typeof addStory>[0] = {}) {
  const story = await addStory(options);
  await explain(story.id, story.itemIds);
  return story;
}
const good = (reports: { id: number }[]) => ({ value: { enough: true, ...makeContent({ sourceIds: [reports[0].id] }) }, microUsd: 1_000 });
const run = (options: { now?: Date; deadline?: number } = {}) => explainStories(getDb(), { deadline: Date.now() + 60_000, ...options });
const spent = async () => (await getDb().select().from(aiSpend))[0]?.microUsd ?? 0;
const saved = async (id: number) => (await getDb().select().from(storyExplanations).where(eq(storyExplanations.storyId, id)))[0];

(m.url ? describe : describe.skip)("explanations on PostgreSQL", () => {
  let pool: Pool;
  const tables = ["stories", "items", "story_explanations", "ai_spend", "daily_editions", "story_reports", "site_settings"];

  beforeAll(async () => {
    pool = new Pool({ connectionString: m.url });
    await pool.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA};
      ${tables.map((table) => `create table ${SCHEMA}.${table} (like public.${table} including all);`).join("\n")}`);
  });
  beforeEach(async () => {
    await pool.query(`truncate ${tables.map((table) => `${SCHEMA}.${table}`).join(", ")}`);
    env.anthropicApiKey = "key";
    env.explainDailyBudgetUsd = 0.5;
    m.worst.mockReturnValue(40_000);
    m.draft.mockImplementation(async (reports) => good(reports));
    m.throwOnError.mockReturnValue(false);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });
  afterAll(async () => {
    await pool.query(`drop schema if exists ${SCHEMA} cascade`);
    await pool.end();
  });

  describe("writing them", () => {
    it("does nothing without a key, a budget, or permission", async () => {
      await addStory();
      env.anthropicApiKey = undefined;
      expect((await run()).status).toBe("not configured");
      env.anthropicApiKey = "key";
      env.explainDailyBudgetUsd = 0;
      expect((await run()).status).toBe("off");
      env.explainDailyBudgetUsd = 0.5;
      expect(await explanationsEnabled(getDb())).toBe(true);
      await setExplanationsEnabled(getDb(), false);
      expect((await run()).status).toBe("off");
      await setExplanationsEnabled(getDb(), true);
      expect(m.draft).not.toHaveBeenCalled();
      expect(await run()).toMatchObject({ status: "done", written: 1 });
    });

    it("explains recent visible stories with enough text, once, for what they really cost", async () => {
      const story = await addStory();
      await addStory({ hours: 49 });
      await addStory({ hidden: true });
      await addStory({ texts: ["Too short.", null] });
      await addStory({ sourceSlug: "submission" });
      expect(await run()).toEqual({ status: "done", written: 1, rejected: 0, errors: 0, waiting: 0, error: null });
      expect(await saved(story.id)).toMatchObject({ content: { sourceIds: [story.itemIds[0]] }, attempts: 1, error: null, hiddenAt: null });
      expect(await spent()).toBe(1_000);
      expect(await run()).toMatchObject({ written: 0 });
      expect(m.draft).toHaveBeenCalledTimes(1);
    });

    it("has nothing to do on an empty site", async () => {
      expect(await run()).toMatchObject({ status: "done", written: 0, waiting: 0 });
    });

    it("rewrites when a report joins, and stays hidden if an admin hid it", async () => {
      const story = await addStory({ texts: [TEXT, `Second outlet: ${TEXT}`] });
      await run();
      expect(await run()).toMatchObject({ written: 0 });
      await getDb().update(storyExplanations).set({ hiddenAt: NOW });
      const other = await addStory({ texts: [`Third outlet: ${TEXT}`] });
      await getDb().update(items).set({ storyId: story.id }).where(eq(items.storyId, other.id));
      expect(await run()).toMatchObject({ written: 1 });
      expect((await saved(story.id)).hiddenAt).not.toBeNull();
    });

    it("tells the model what was wrong, then gives up after two runs of two drafts", async () => {
      const story = await addStory();
      m.draft.mockResolvedValue({ value: null, microUsd: 1_000 });
      expect(await run()).toMatchObject({ written: 0, rejected: 1 });
      expect(m.draft.mock.calls.map((call) => call[1])).toEqual([null, "It did not match the required format."]);
      expect(await saved(story.id)).toMatchObject({ content: null, attempts: 1 });
      expect(await run()).toMatchObject({ rejected: 1 });
      expect(await run()).toMatchObject({ rejected: 0 });
      expect(m.draft).toHaveBeenCalledTimes(4);
    });

    it("keeps the earlier text when a rewrite fails", async () => {
      const story = await addExplained();
      m.draft.mockResolvedValue({ value: null, microUsd: 1_000 });
      await run();
      expect((await saved(story.id)).content).toMatchObject({ sourceIds: story.itemIds });
    });

    it("does not ask again when the model says there is too little", async () => {
      const story = await addStory();
      m.draft.mockResolvedValue({ value: { enough: false, ...makeContent() }, microUsd: 1_000 });
      expect(await run()).toMatchObject({ rejected: 1 });
      expect(await run()).toMatchObject({ rejected: 0 });
      expect(m.draft).toHaveBeenCalledTimes(1);
      expect(await saved(story.id)).toMatchObject({ error: NOT_ENOUGH, attempts: 2 });
    });

    it("never spends past the daily cap, even with calls in parallel", async () => {
      for (let i = 0; i < 6; i += 1) await addStory();
      env.explainDailyBudgetUsd = 0.1;
      m.draft.mockImplementation(async (reports) => ({ ...good(reports), microUsd: 40_000 }));
      expect(await run()).toMatchObject({ written: 2, waiting: 4 });
      expect(await spent()).toBe(80_000);
      expect(await run()).toMatchObject({ written: 0, waiting: 4 });
      env.explainDailyBudgetUsd = 0.03;
      expect(await run({ now: ago(-24) })).toMatchObject({ written: 0 });
      expect(m.draft).toHaveBeenCalledTimes(2);
    });

    it("stops at the deadline and leaves the rest for later", async () => {
      await addStory();
      expect(await run({ deadline: Date.now() - 1 })).toMatchObject({ status: "done", written: 0, waiting: 1 });
      expect(await spent()).toBe(0);
    });

    it("skips one failure, but stops everything when the setup is wrong", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      for (let i = 0; i < 7; i += 1) await addStory();
      m.draft.mockRejectedValueOnce("odd");
      expect(await run()).toMatchObject({ status: "done", written: 6, errors: 1, error: "odd" });
      // The lost call may have been billed, so its reservation stays.
      expect(await spent()).toBe(46_000);
      await getDb().delete(storyExplanations);
      m.draft.mockRejectedValue(new ExplainSetupError("bad key"));
      const failed = await run();
      expect(failed).toMatchObject({ status: "failed", written: 0, error: "bad key" });
      expect(failed.waiting).toBeGreaterThanOrEqual(3);
    });

    it("prefers the feed's longer text, trusted outlets, and caps what it sends", () => {
      const item = (id: number, overrides: Partial<StoryItem>) => ({
        id, title: `T${id}`, source: "S", sourceSlug: "site", sourceWeight: 1, summary: "Short.", rawJson: null, publishedAt: ago(1), firstSeen: NOW, ...overrides,
      }) as StoryItem;
      const reports = toReports([
        item(1, { summary: null }), item(2, { sourceWeight: 5, rawJson: { feedText: "f".repeat(2_000) } }), item(3, { rawJson: { feedText: 7 } }),
        ...Array.from({ length: 9 }, (_, i) => item(10 + i, { publishedAt: ago(5) })),
      ]);
      expect(reports).toHaveLength(8);
      expect(reports[0]).toMatchObject({ id: 2, text: "f".repeat(1_500) });
      expect(toReports([item(1, { summary: null }), item(3, { rawJson: { feedText: 7 } })]).map((report) => report.text)).toEqual(["", "Short."]);
    });
  });

  describe("building the edition", () => {
    const edition = async (date = TODAY) => (await getDb().select().from(dailyEditions).where(eq(dailyEditions.date, date)))[0]?.storyIds;

    it("waits for three stories", async () => {
      expect(await buildEdition(getDb(), NOW)).toEqual({ date: TODAY, stories: 0, explained: 0, saved: false });
      await addStory();
      await addStory();
      expect((await buildEdition(getDb(), NOW)).saved).toBe(false);
      expect(await edition()).toBeUndefined();
    });

    it("lists headlines by rank until enough stories are explained, then upgrades once", async () => {
      const low = await addStory({ weight: 1 });
      const top = await addExplained({ weight: 9 });
      const mid = await addStory({ weight: 5 });
      await addStory({ hours: 40, weight: 50 });
      await addStory({ hidden: true, weight: 50 });
      expect(await buildEdition(getDb(), NOW)).toEqual({ date: TODAY, stories: 3, explained: 1, saved: true });
      expect(await edition()).toEqual([top.id, mid.id, low.id]);
      const better = [await addExplained({ weight: 4 }), await addExplained({ weight: 3 })];
      expect(await buildEdition(getDb(), NOW)).toMatchObject({ stories: 3, explained: 3, saved: true });
      expect(await edition()).toEqual([top.id, ...better.map((story) => story.id)]);
      expect(await buildEdition(getDb(), NOW)).toEqual({ date: TODAY, stories: 3, explained: 3, saved: false });
    });

    it("does not repeat earlier editions, and holds at most seven", async () => {
      const old = await addExplained({ weight: 9 });
      await getDb().insert(dailyEditions).values({ date: dayBefore(1), storyIds: [old.id] });
      for (let i = 0; i < 9; i += 1) await addExplained();
      await buildEdition(getDb(), NOW);
      expect(await edition()).toHaveLength(7);
      expect(await edition()).not.toContain(old.id);
    });

    it("ignores explanations that are hidden, failed, or switched off", async () => {
      for (let i = 0; i < 3; i += 1) await addExplained();
      await getDb().update(storyExplanations).set({ hiddenAt: NOW });
      expect(await buildEdition(getDb(), NOW)).toMatchObject({ stories: 3, explained: 0 });
      await getDb().update(storyExplanations).set({ hiddenAt: null });
      await setExplanationsEnabled(getDb(), false);
      expect(await buildEdition(getDb())).toMatchObject({ explained: 0, saved: false });
    });
  });

  describe("reading them", () => {
    const view = async (id: number) => (await readStoriesById([id]))[0];

    it("shows an explanation with its sources, whatever the story's age", async () => {
      const fresh = await addExplained({ texts: [TEXT, TEXT] });
      const old = await addExplained({ hours: 24 * 40 });
      const plain = await addStory();
      expect(await getExplanation(await view(fresh.id))).toMatchObject({ whatHappened: makeContent().whatHappened, sources: [{ id: fresh.itemIds[0] }, { id: fresh.itemIds[1] }] });
      expect((await getExplanation(await view(old.id)))?.sources).toHaveLength(1);
      expect(await getExplanation(await view(plain.id))).toBeNull();
    });

    it("finds each story's own text however the shared reads are split", async () => {
      const made = [];
      for (let i = 0; i < 5; i += 1) made.push(await addExplained());
      for (const { id, itemIds } of made) expect((await getExplanation(await view(id)))?.sources.map((source) => source.id)).toEqual(itemIds);
    });

    it("stops showing one that is hidden, switched off, or missing a source", async () => {
      const story = await addExplained({ texts: [TEXT, TEXT] });
      await getDb().update(items).set({ status: "rejected" }).where(eq(items.id, story.itemIds[1]));
      expect(await getExplanation(await view(story.id))).toBeNull();
      await getDb().update(items).set({ status: "approved" });
      expect(await getExplanation(await view(story.id))).not.toBeNull();
      await getDb().update(storyExplanations).set({ hiddenAt: NOW });
      expect(await getExplanation(await view(story.id))).toBeNull();
      await getDb().update(storyExplanations).set({ hiddenAt: null });
      await setExplanationsEnabled(getDb(), false);
      expect(await getExplanation(await view(story.id))).toBeNull();
    });

    it("keeps the story when explanations cannot be read", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const story = await view((await addExplained()).id);
      for (const cause of [new Error("down"), "odd"]) {
        vi.mocked(getDb).mockImplementationOnce(() => { throw cause; });
        expect(await getExplanation(story)).toBeNull();
      }
      expect(log).toHaveBeenLastCalledWith("[explanations]", "odd");
    });

    it("serves an edition in its saved order, without what was hidden since", async () => {
      const [a, b, c] = [await addStory(), await addExplained(), await addExplained()];
      await getDb().insert(dailyEditions).values([{ date: TODAY, storyIds: [c.id, a.id, b.id] }, { date: dayBefore(1), storyIds: [a.id] }, { date: dayBefore(2), storyIds: [] }]);
      const read = async () => (await getEdition(TODAY)).edition?.stories.map(({ story, explanation }) => [story.id, explanation !== null]);
      expect(await read()).toEqual([[c.id, true], [a.id, false], [b.id, true]]);
      expect((await getEditionList()).editions).toMatchObject([
        { date: TODAY, storyCount: 3, explainedCount: 2, headlines: [expect.any(String), expect.any(String), expect.any(String)] }, { date: dayBefore(1), storyCount: 1, explainedCount: 0 },
      ]);
      await getDb().update(stories).set({ hiddenAt: NOW }).where(eq(stories.id, a.id));
      expect(await read()).toEqual([[c.id, true], [b.id, true]]);
      expect((await getEditionList()).editions.map((edition) => edition.date)).toEqual([TODAY]);
      expect(await getEdition(dayBefore(1))).toEqual({ edition: null, error: null });
      expect(await getEdition("2020-01-01")).toEqual({ edition: null, error: null });
    });

    it("tells an outage from an empty archive, and fails the build on one", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      expect(await getEditionList()).toEqual({ editions: [], error: null });
      const fail = (cause: unknown) => vi.mocked(getDb).mockImplementationOnce(() => { throw cause; });
      fail(new Error("down"));
      expect(await getEdition(TODAY)).toEqual({ edition: null, error: "down" });
      fail("odd");
      expect(await getEditionList()).toEqual({ editions: [], error: "odd" });
      m.throwOnError.mockReturnValue(true);
      fail(new Error("down"));
      await expect(getEditionList()).rejects.toThrow("down");
    });

    it("gives an admin the open reports, the switch, and each story's AI text state", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const [shown, hidden, none] = [await addExplained(), await addExplained(), await addStory()];
      await getDb().update(storyExplanations).set({ hiddenAt: NOW }).where(eq(storyExplanations.storyId, hidden.id));
      await getDb().insert(storyReports).values([{ storyId: shown.id, reason: "wrong", note: "No." }, { storyId: none.id, reason: "other", resolvedAt: NOW }]);
      expect(await getOpenReports()).toMatchObject({ reports: [{ title: shown.title, href: `/news/${shown.slug}`, reason: "wrong", note: "No." }], enabled: true, error: null });
      const state = new Map((await getAdminStories()).stories.map((story) => [story.id, story.explanation]));
      expect([shown, hidden, none].map((story) => state.get(story.id))).toEqual(["shown", "hidden", null]);
      for (const [cause, error] of [[new Error("down"), "down"], ["odd", "odd"]] as const) {
        vi.mocked(getDb).mockImplementationOnce(() => { throw cause; });
        expect(await getOpenReports()).toEqual({ reports: [], enabled: false, error });
      }
    });

    it("saves a reader's report, but not about a hidden or unknown story", async () => {
      const [shown, hidden] = [await addStory(), await addStory({ hidden: true })];
      const send = async (storyId: number) => (await report(new Request("https://x.dev/api/report", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ storyId, reason: "grouping", note: "Two events." }),
      }))).status;
      expect([await send(shown.id), await send(hidden.id), await send(2_000_000_000)]).toEqual([200, 404, 404]);
      expect((await getOpenReports()).reports).toMatchObject([{ href: `/news/${shown.slug}`, reason: "grouping", note: "Two events." }]);
    });

    it("asks for nothing when given no stories", async () => {
      expect(await readStoriesById([])).toEqual([]);
    });
  });
});
