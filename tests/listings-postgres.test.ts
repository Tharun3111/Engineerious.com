import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { aiSpend, items, papers, repos, siteSettings, stories, storyReports } from "@/db/schema";
import { makeCandidate, makeSourcePaper, makeSummary } from "@/tests/listing-fixtures";

/** Runs in its own Postgres schema, so it cannot disturb seeded browser-test data. */
const SCHEMA = "listing_tests";
const m = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const url = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dlisting_tests,public` : undefined;
  if (url) process.env.DATABASE_URL = url;
  delete process.env.VERCEL_ENV;
  return { url, call: vi.fn(), worst: vi.fn(), throwOnError: vi.fn(() => false) };
});
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb), shouldFailOnDatabaseError: m.throwOnError };
});
vi.mock("@/lib/explain-model", async (original) => ({ ...(await original<typeof import("@/lib/explain-model")>()), callModel: m.call, worstCaseCost: m.worst }));
vi.mock("@/lib/public-rate-limit", () => ({ enforcePublicMutationRateLimit: async () => ({ status: "allowed" }) }));
vi.mock("next/cache", () => ({ unstable_cache: (read: unknown) => read, revalidateTag: vi.fn(), revalidatePath: vi.fn() }));

import { POST as report } from "@/app/api/report/route";
import { getDb } from "@/lib/db";
import { env as realEnv } from "@/lib/env";
import { setExplanationsEnabled } from "@/lib/explain";
import { ExplainSetupError } from "@/lib/explain-model";
import { NOT_ENOUGH } from "@/lib/explain-rules";
import { getOpenReports } from "@/lib/explanation-queries";
import { PAPER_BUDGET_SHARE, summarisePapers } from "@/lib/paper-explain";
import { getPaper, getPapers } from "@/lib/paper-queries";
import { savePapers } from "@/lib/paper-sync";
import { paperNews } from "@/lib/paper-source";
import { paperIdFromUrl, rankPapers, type PaperQuery } from "@/lib/papers";
import { getRepos } from "@/lib/repo-queries";
import { syncRepos } from "@/lib/repo-sync";
import { buildStories } from "@/lib/story-build";
import { getStoriesLinking } from "@/lib/story-queries";
import { urlHash } from "@/lib/dedupe";

const env = realEnv as { anthropicApiKey?: string; explainDailyBudgetUsd: number };
const NOW = new Date();
const TODAY = NOW.toISOString().slice(0, 10);
const paper = (n: number, overrides: Parameters<typeof makeSourcePaper>[1] = {}) => makeSourcePaper(`2612.0000${n}`, { listedOn: TODAY, votes: n, ...overrides });
const good = { value: { enough: true, ...makeSummary() }, microUsd: 1_000 };
const summarise = (deadline = Date.now() + 60_000) => summarisePapers(getDb(), { now: NOW, deadline });
const row = async (id: string) => (await getDb().select().from(papers).where(eq(papers.id, id)))[0];
const spent = async () => (await getDb().select().from(aiSpend))[0]?.microUsd ?? 0;

describe.skipIf(!m.url)("papers and projects in Postgres", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = new Pool({ connectionString: m.url });
    const tables = ["stories", "items", "papers", "repos", "ai_spend", "site_settings", "story_reports", "story_explanations"];
    await pool.query(
      `drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA}; ` +
        tables.map((table) => `create table ${SCHEMA}.${table} (like public.${table} including all);`).join(" "),
    );
  });
  afterAll(async () => {
    await pool.query(`drop schema ${SCHEMA} cascade`);
    await pool.end();
  });
  beforeEach(async () => {
    await pool.query("truncate stories, items, papers, repos, ai_spend, site_settings, story_reports");
    env.anthropicApiKey = "key";
    env.explainDailyBudgetUsd = 0.5;
    m.worst.mockReturnValue(10_000);
    m.call.mockResolvedValue(good);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.clearAllMocks());

  describe("saving papers", () => {
    it("updates votes upward, keeps a known code link, and is safe to repeat", async () => {
      expect(await savePapers(getDb(), [paper(1, { votes: 9, repoUrl: "https://github.com/a/b" }), paper(2)])).toBe(2);
      await savePapers(getDb(), [paper(1, { votes: 4, title: "New title here", listedOn: "2020-01-01" })]);
      expect(await row("2612.00001")).toMatchObject({ votes: 9, repoUrl: "https://github.com/a/b", title: "New title here", listedOn: TODAY });
      await savePapers(getDb(), [paper(1, { votes: 12, repoUrl: "https://github.com/c/d" })]);
      expect(await row("2612.00001")).toMatchObject({ votes: 12, repoUrl: "https://github.com/c/d" });
    });

    it("drops a summary only when the abstract it came from changed", async () => {
      await savePapers(getDb(), [paper(1)]);
      await summarise();
      await savePapers(getDb(), [paper(1, { votes: 50 })]);
      expect(await row("2612.00001")).toMatchObject({ attempts: 1, summary: makeSummary() });
      await savePapers(getDb(), [paper(1, { abstract: `Revised. ${paper(1).abstract}` })]);
      expect(await row("2612.00001")).toMatchObject({ attempts: 0, summary: null, summaryModel: null, summarisedAt: null, error: null });
    });
  });

  describe("summarising", () => {
    it("starts with the most voted, sends only the title and abstract, and does each once", async () => {
      await savePapers(getDb(), [paper(1), paper(3), paper(2)]);
      expect(await summarise()).toEqual({ status: "done", written: 3, rejected: 0, errors: 0, waiting: 0, error: null });
      const prompts = m.call.mock.calls.map(([, prompt]) => JSON.parse(prompt));
      expect(prompts[0]).toEqual({ title: paper(3).title, abstract: paper(3).abstract });
      expect(prompts.map(({ title }) => title)).toEqual([3, 2, 1].map((n) => paper(n).title));
      expect(await spent()).toBe(3_000);
      expect((await summarise()).written).toBe(0);
    });

    it("skips hidden, old and already failed papers, and stops at ten", async () => {
      await savePapers(getDb(), [paper(1), paper(2, { listedOn: "2026-01-01" }), paper(3)]);
      await getDb().update(papers).set({ hiddenAt: NOW }).where(eq(papers.id, "2612.00001"));
      await getDb().update(papers).set({ attempts: 2 }).where(eq(papers.id, "2612.00003"));
      expect((await summarise()).written).toBe(0);
      await savePapers(getDb(), Array.from({ length: 12 }, (_, i) => makeSourcePaper(`2612.100${10 + i}`, { listedOn: TODAY })));
      expect((await summarise()).written).toBe(10);
    });

    it("explains the fault once, then waits for another day, then gives up", async () => {
      await savePapers(getDb(), [paper(1)]);
      m.call.mockResolvedValue({ value: null, microUsd: 500 });
      expect(await summarise()).toMatchObject({ written: 0, rejected: 1 });
      expect(m.call.mock.calls.map((call) => call[3])).toEqual([null, "It did not match the required format."]);
      expect(await row("2612.00001")).toMatchObject({ attempts: 1, summary: null, error: "It did not match the required format." });
      await summarise();
      await summarise();
      expect(m.call).toHaveBeenCalledTimes(4);
    });

    it("does not ask again when the abstract says too little", async () => {
      await savePapers(getDb(), [paper(1)]);
      m.call.mockResolvedValue({ value: { ...good.value, enough: false }, microUsd: 500 });
      await summarise();
      await summarise();
      expect(m.call).toHaveBeenCalledOnce();
      expect(await row("2612.00001")).toMatchObject({ attempts: 2, error: NOT_ENOUGH });
    });

    it("leaves most of the day's budget for the news", async () => {
      await savePapers(getDb(), [paper(1), paper(2), paper(3)]);
      const share = 500_000 * PAPER_BUDGET_SHARE;
      await getDb().insert(aiSpend).values({ day: TODAY, microUsd: share - 10_000 });
      m.call.mockResolvedValue({ ...good, microUsd: 10_000 });
      expect(await summarise()).toMatchObject({ status: "done", written: 1, waiting: 2 });
      expect(await spent()).toBe(share);
      m.worst.mockReturnValue(share + 1);
      expect((await summarise()).written).toBe(0);
    });

    it("stops when time runs out", async () => {
      await savePapers(getDb(), [paper(1)]);
      expect(await summarise(Date.now() - 1)).toMatchObject({ written: 0, waiting: 1 });
      expect([m.call.mock.calls.length, await spent()]).toEqual([0, 0]);
    });

    it("carries on past one failed call, and stops for a bad key", async () => {
      await savePapers(getDb(), [paper(1), paper(2)]);
      m.call.mockRejectedValueOnce("timeout");
      expect(await summarise()).toMatchObject({ status: "done", written: 1, errors: 1, error: "timeout", waiting: 0 });
      // Nobody knows what the lost call cost, so its reservation stands.
      expect(await spent()).toBe(11_000);
      m.call.mockRejectedValue(new ExplainSetupError("bad key"));
      expect(await summarise()).toMatchObject({ status: "failed", errors: 1, error: "bad key", waiting: 1 });
    });

    it("does nothing without a key, a budget, or when an admin has switched AI text off", async () => {
      await savePapers(getDb(), [paper(1)]);
      env.anthropicApiKey = undefined;
      expect((await summarise()).status).toBe("not configured");
      env.anthropicApiKey = "key";
      env.explainDailyBudgetUsd = 0;
      expect((await summarise()).status).toBe("off");
      env.explainDailyBudgetUsd = 0.5;
      await setExplanationsEnabled(getDb(), false);
      expect((await summarisePapers(getDb(), { deadline: Date.now() + 1_000 })).status).toBe("off");
      expect(m.call).not.toHaveBeenCalled();
    });
  });

  describe("reading papers", () => {
    it("lists recent ones, finds older ones, and never shows hidden ones", async () => {
      await savePapers(getDb(), [paper(1), paper(2), paper(3, { listedOn: "2020-01-01" })]);
      await getDb().update(papers).set({ hiddenAt: NOW }).where(eq(papers.id, "2612.00002"));
      expect((await getPapers()).papers.map(({ id }) => id)).toEqual(["2612.00001"]);
      expect((await getPaper("2612.00001")).paper).toMatchObject({ publishedAt: "2026-12-20T00:00:00.000Z", listedOn: TODAY });
      expect((await getPaper("2612.00003")).paper?.id).toBe("2612.00003");
      expect(await getPaper("2612.00002")).toEqual({ paper: null, error: null });
    });

    const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);
    const listed = async (query: PaperQuery) => rankPapers((await getPapers()).papers, query).map(({ id }) => id);

    it("tells this week from this month", async () => {
      await savePapers(getDb(), [
        paper(1, { repoUrl: "https://github.com/a/b" }), paper(2, { listedOn: daysAgo(18), votes: 90 }), paper(3, { listedOn: daysAgo(45), votes: 99 }),
      ]);
      expect(await listed({ period: "week", code: false })).toEqual(["2612.00001"]);
      expect(await listed({ period: "month", code: false })).toEqual(["2612.00002", "2612.00001"]);
      expect(await listed({ period: "month", code: true })).toEqual(["2612.00001"]);
    });

    it("keeps the true top of every list when there are far more papers than it can hold", async () => {
      const many = Array.from({ length: 1_400 }, (_, i) => makeSourcePaper(`2612.${10_000 + i}`, {
        // Today's have no votes yet, and equal votes are common.
        listedOn: daysAgo(i % 35), votes: i % 35 === 0 ? 0 : (i * 7_919) % 97, repoUrl: i % 3 === 0 ? "https://github.com/a/b" : null,
      }));
      await savePapers(getDb(), many);
      const everything = many.map((entry) => ({ ...entry, publishedAt: "", summary: null }));
      expect((await getPapers()).papers.length).toBeLessThanOrEqual(400);
      for (const period of ["week", "month"] as const) for (const code of [false, true]) {
        expect((await listed({ period, code })).slice(0, 30), `${period} ${code}`).toEqual(rankPapers(everything, { period, code }).slice(0, 30).map(({ id }) => id));
      }
    });

    it("keeps an older paper we have summarised", async () => {
      await savePapers(getDb(), [paper(1), paper(2, { listedOn: daysAgo(60) }), paper(3, { listedOn: daysAgo(60) })]);
      await getDb().update(papers).set({ summary: makeSummary() }).where(eq(papers.id, "2612.00002"));
      expect((await getPapers()).papers.map(({ id }) => id)).toEqual(["2612.00001", "2612.00002"]);
    });

    it("removes every summary when AI text is switched off", async () => {
      await savePapers(getDb(), [paper(1), paper(2, { listedOn: "2020-01-01" })]);
      await getDb().update(papers).set({ summary: makeSummary() });
      expect((await getPaper("2612.00002")).paper?.summary).toEqual(makeSummary());
      await setExplanationsEnabled(getDb(), false);
      expect((await getPapers()).papers[0].summary).toBeNull();
      expect((await getPaper("2612.00002")).paper?.summary).toBeNull();
    });

    it("tells an outage apart from nothing found", async () => {
      vi.mocked(getDb).mockImplementation(() => { throw new Error("down"); });
      expect(await getPapers()).toEqual({ papers: [], error: "down" });
      expect(await getPaper("2612.00001")).toEqual({ paper: null, error: "down" });
      expect(await getRepos()).toEqual({ repos: [], checkedAt: null, error: "down" });
      expect(await getStoriesLinking(() => true)).toEqual([]);
      m.throwOnError.mockReturnValue(true);
      await expect(getPapers({ keepLastGood: true })).rejects.toThrow("down");
      await expect(getRepos({ keepLastGood: true })).rejects.toThrow("down");
      m.throwOnError.mockReturnValue(false);
      expect((await getPapers({ keepLastGood: true })).error).toBe("down");
      const actual = await vi.importActual<typeof import("@/lib/db")>("@/lib/db");
      vi.mocked(getDb).mockImplementation(actual.getDb);
      // The list loads, then the lookup of an older paper fails.
      for (let call = 0; call < 3; call += 1) vi.mocked(getDb).mockImplementationOnce(actual.getDb);
      vi.mocked(getDb).mockImplementationOnce(() => { throw "odd"; });
      expect(await getPaper("2612.00009")).toEqual({ paper: null, error: "odd" });
      vi.mocked(getDb).mockImplementationOnce(() => { throw "odd"; });
      expect((await getRepos()).error).toBe("odd");
    });
  });

  describe("papers and releases in the news", () => {
    it("become stories that the paper page can find", async () => {
      const [news] = paperNews([paper(1, { votes: 90 })], NOW);
      const release = { type: "oss" as const, title: "vLLM 0.12.0 released", url: "https://github.com/vllm-project/vllm/releases/tag/v0.12.0", source: "GitHub Releases", sourceSlug: "github-releases" };
      await getDb().insert(items).values([
        { ...news, urlHash: urlHash(news.url), rawJson: news.raw },
        { ...release, urlHash: urlHash(release.url) },
        { ...release, title: "vllm-project/vllm v0.12.1", url: `${release.url}1`, urlHash: "x" },
        { ...release, title: "Fine AI project", sourceSlug: "github-search", url: "https://github.com/a/b", urlHash: "y" },
      ]);
      expect(await buildStories(getDb(), NOW)).toMatchObject({ considered: 3, relevant: 2, created: 2 });
      const found = await getStoriesLinking((url) => paperIdFromUrl(url) === "2612.00001");
      expect(found).toHaveLength(1);
      expect(found[0].topics).toContain("research");
    });
  });

  describe("reports", () => {
    it("lists stories and papers together, and the database refuses a report on both or neither", async () => {
      await savePapers(getDb(), [paper(1)]);
      const [story] = await getDb().insert(stories).values({ slug: "a-01234567", title: "Story A", publisherCount: 1, rankWeight: 1, firstPublishedAt: NOW, lastPublishedAt: NOW }).returning();
      await getDb().insert(storyReports).values({ storyId: story.id, reason: "wrong", createdAt: new Date(NOW.getTime() - 1_000) });
      await getDb().insert(storyReports).values({ paperId: "2612.00001", reason: "rights", note: "Hi", createdAt: NOW });
      expect((await getOpenReports()).reports.map(({ title, href, note }) => [title, href, note])).toEqual([[paper(1).title, "/papers/2612.00001", "Hi"], ["Story A", "/news/a-01234567", null]]);
      await expect(getDb().insert(storyReports).values({ reason: "wrong" })).rejects.toThrow();
      await expect(getDb().insert(storyReports).values({ storyId: story.id, paperId: "2612.00001", reason: "wrong" })).rejects.toThrow();
    });
  });

  it("saves a reader's report about a paper, but not a hidden or unknown one", async () => {
    await savePapers(getDb(), [paper(1), paper(2)]);
    await getDb().update(papers).set({ hiddenAt: NOW }).where(eq(papers.id, "2612.00002"));
    const send = async (paperId: string) => (await report(new Request("https://x.dev/api/report", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ paperId, reason: "wrong" }),
    }))).status;
    expect([await send("2612.00001"), await send("2612.00002"), await send("2612.99999"), await send("nope")]).toEqual([200, 404, 404, 400]);
    expect((await getOpenReports()).reports.map(({ href }) => href)).toEqual(["/papers/2612.00001"]);
  });

  describe("projects", () => {
    const fresh = { createdAt: new Date(NOW.getTime() - 60 * 86_400_000), pushedAt: NOW };
    const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
    it("builds star history and shows only what the latest sync kept", async () => {
      const search = (list: Parameters<typeof makeCandidate>[]) => async () => list.map(([id, extra]) => makeCandidate(id, { ...fresh, ...extra }));
      expect(await syncRepos(getDb(), NOW, search([[1], [2], [3, { license: null }]]))).toEqual({ found: 3, listed: 2 });
      await syncRepos(getDb(), NOW, search([[1, { stars: 2_010 }], [2]]));
      await syncRepos(getDb(), later(7), search([[1, { stars: 2_500, name: "acme/renamed" }]]));
      const { repos: list, checkedAt } = await getRepos();
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ name: "acme/renamed", category: "agents", starHistory: [{ date: TODAY, stars: 2_010 }, { stars: 2_500 }] });
      expect(checkedAt).toBe(later(7).toISOString());
      await syncRepos(getDb(), later(8), search([[2]]));
      expect((await getRepos()).repos[0].starHistory).toHaveLength(2);
    });

    it("keeps a project hidden through later syncs", async () => {
      const search = async () => [makeCandidate(1, fresh), makeCandidate(2, fresh)];
      await syncRepos(getDb(), NOW, search);
      await getDb().update(repos).set({ hiddenAt: NOW }).where(eq(repos.id, 1));
      await syncRepos(getDb(), later(1), search);
      expect((await getRepos()).repos.map(({ id }) => id)).toEqual([2]);
    });

    it("keeps yesterday's list when nothing passes", async () => {
      expect(await getRepos()).toEqual({ repos: [], checkedAt: null, error: null });
      await syncRepos(getDb(), NOW, async () => [makeCandidate(1, fresh)]);
      await expect(syncRepos(getDb(), later(1), async () => [makeCandidate(1, { ...fresh, stars: 3 })])).rejects.toThrow("None of 1 projects");
      expect((await getRepos()).repos).toHaveLength(1);
    });
  });

  it("starts from a clean switch each time", async () => {
    expect(await getDb().select().from(siteSettings)).toEqual([]);
  });
});
