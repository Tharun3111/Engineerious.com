import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SCHEMA = "daily_cron_tests";
const DATE = "2026-08-25";
const m = vi.hoisted(() => ({ db: null as unknown, gather: vi.fn(), quotes: vi.fn(), synthesize: vi.fn(), write: vi.fn(), review: vi.fn(), reviewLegacy: vi.fn(), revalidateTag: vi.fn(), expire: vi.fn(), submitUrls: vi.fn() }));
const url = vi.hoisted(() => {
  process.env.CRON_SECRET = "cron-test";
  const base = process.env.TEST_DATABASE_URL;
  return base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Ddaily_cron_tests,public` : "";
});
vi.mock("next/cache", async (original) => ({ ...(await original<typeof import("next/cache")>()), revalidateTag: m.revalidateTag }));
vi.mock("@/lib/db", async (original) => ({ ...(await original<typeof import("@/lib/db")>()), getDb: () => m.db }));
vi.mock("@/lib/time", async (original) => ({ ...(await original<typeof import("@/lib/time")>()), todayChicago: () => "2026-08-25" }));
vi.mock("@/lib/data-cache", async (original) => ({ ...(await original<typeof import("@/lib/data-cache")>()), expireNow: m.expire }));
vi.mock("@/lib/indexnow", () => ({ submitUrls: m.submitUrls }));
vi.mock("@/lib/adapters/tavily", () => ({ gatherResearch: m.gather }));
vi.mock("@/lib/stocks", () => ({ gatherStockQuotes: m.quotes }));
vi.mock("@/lib/research", async (original) => ({ ...(await original<typeof import("@/lib/research")>()), synthesizeResearch: m.synthesize }));
vi.mock("@/lib/write", async (original) => ({ ...(await original<typeof import("@/lib/write")>()), writeDailyBrief: m.write }));
vi.mock("@/lib/review", async (original) => ({ ...(await original<typeof import("@/lib/review")>()), reviewDailyBrief: m.review, reviewDaily: m.reviewLegacy }));

import { GET as digestRoute } from "@/app/api/cron/daily-digest/route";
import { GET as writeRoute } from "@/app/api/cron/daily-write/route";
import { GET as rankRoute } from "@/app/api/cron/rank/route";
import { digests, items, posts, researchRuns, siteSettings, stockQuotes } from "@/db/schema";
import { collectDailySourceUrls, factualContentHash, type DailyBriefDraft } from "@/lib/daily-brief";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { raceDatabase } from "@/tests/race-db";

const ask = (route: (request: Request) => Promise<Response>, secret = "cron-test") => route(new Request("https://x.dev/api/cron/run", { headers: { authorization: `Bearer ${secret}` } }));
const finding = { title: "A release", summary: "A source describes it.", sourceUrls: ["https://openai.com/a", "https://x.dev/b"], category: "research", novelty: "high" };
const quote = (more: object = {}) => ({ ticker: "NVDA", percentChange: 4.2, finnhub: { c: 1 }, twelvedata: null, headline: null, crossChecked: false, flagged: false, flagReason: null, ...more });
const verdict = { groundingViolations: [], voiceViolations: ["Too formal"], overallVerdict: "Fine", readsAsGenericAiContent: false };
/** The fixture, moved to publishers a brief may rest on. */
const draft: DailyBriefDraft = JSON.parse(
  JSON.stringify(makeDailyBrief({ myTake: "" })).replaceAll("https://example.com/", "https://openai.com/").replace("https://docs.example.com/", "https://anthropic.com/").replace("https://github.com/example/", "https://github.blog/"),
);
const HOUR = 3_600_000;
const NOTHING_PROVED = "Only 0 of 3 stories passed the checks. At least 3 are needed.";

describe.skipIf(!url)("daily pipeline", () => {
  const race = raceDatabase(url || "postgresql://localhost/none");
  const { db } = race;
  beforeAll(async () => {
    m.db = db;
    await race.open(SCHEMA, ["digests", "research_runs", "stock_quotes", "items", "posts", "site_settings"]);
  });
  afterAll(() => race.close(SCHEMA));
  beforeEach(async () => {
    await race.run(`truncate ${["digests", "research_runs", "stock_quotes", "items", "posts", "site_settings"].map((name) => `${SCHEMA}.${name}`).join(", ")}`);
    vi.clearAllMocks();
    for (const level of ["error", "warn"] as const) vi.spyOn(console, level).mockImplementation(() => undefined);
    m.gather.mockResolvedValue({ gathered: [{ query: "q", results: [] }], creditsUsed: 2, errors: [] });
    m.quotes.mockResolvedValue([]);
    m.synthesize.mockResolvedValue({ findings: [finding] });
    m.write.mockResolvedValue(draft);
    m.review.mockResolvedValue(verdict);
    m.reviewLegacy.mockResolvedValue(verdict);
  });

  const digest = async () => (await db.select().from(digests).where(eq(digests.date, DATE)))[0];
  const addDigest = async (more: Partial<typeof digests.$inferInsert> = {}) => (await db.insert(digests).values({ date: DATE, ...more }).returning())[0];
  const addRun = (digestId: number, findings: unknown = [finding], gatheredItems: unknown = null) => db.insert(researchRuns).values({ digestId, date: DATE, findings, gatheredItems });
  const answer = async (route: (request: Request) => Promise<Response>) => (await ask(route)).json();
  const old = new Date(Date.now() - HOUR);

  it("turns away callers without the secret", async () => {
    for (const route of [digestRoute, writeRoute, rankRoute]) expect((await ask(route, "wrong")).status).toBe(401);
  });

  describe("research", () => {
    it("saves findings and prices, once a day", async () => {
      await db.insert(items).values([["a", "approved", new Date()], ["b", "pending", new Date()], ["c", "approved", new Date(Date.now() - 49 * HOUR)], ["d", "approved", new Date()]].map(([slug, status, firstSeen]) => ({ type: "news", status, title: slug, url: `https://${slug === "d" ? "x.dev" : "openai.com"}/${slug}`, urlHash: String(slug), source: "S", sourceSlug: "s", firstSeen })) as (typeof items.$inferInsert)[]);
      m.quotes.mockResolvedValue([quote(), quote({ ticker: "AMD", flagged: true, flagReason: "no usable data" })]);
      const body = await answer(digestRoute);
      expect(body).toMatchObject({ ok: true, date: DATE, recentItemsConsidered: 1, tavilyCreditsUsed: 2, degraded: false, findingsCount: 1, coverageNotes: null, stockTickersChecked: 2, stockFlagged: [{ ticker: "AMD", reason: "no usable data" }], stockError: null });
      expect(await db.select().from(researchRuns)).toMatchObject([{ digestId: body.digestId, findings: [finding], tavilyCreditsUsed: 2 }]);
      expect(await db.select().from(stockQuotes)).toHaveLength(2);

      expect((await answer(digestRoute)).skipped).toContain("research already exists");
      expect(m.synthesize).toHaveBeenCalledOnce();
    });

    it("says when every search failed, and keeps notes on gaps", async () => {
      m.gather.mockResolvedValue({ gathered: [], creditsUsed: 0, errors: ["down"] });
      m.synthesize.mockResolvedValue({ findings: [], coverageNotes: "Thin day" });
      expect(await answer(digestRoute)).toMatchObject({ ok: true, degraded: true, tavilyErrors: ["down"], coverageNotes: "Thin day" });
      expect(console.warn).toHaveBeenCalled();
    });

    it("keeps research when saving prices fails", async () => {
      m.quotes.mockResolvedValue([quote()]);
      race.before(/insert into "stock_quotes"/, new Error("disk full"));
      expect(await answer(digestRoute)).toMatchObject({ ok: true, stockError: expect.stringContaining("stock_quotes") });
      expect(await db.select().from(researchRuns)).toHaveLength(1);
    });

    it("marks a failed day and picks it up on the next run", async () => {
      m.synthesize.mockRejectedValueOnce(new Error("model unavailable"));
      const failed = await ask(digestRoute);
      expect([failed.status, await failed.json()]).toEqual([500, { ok: false, error: "model unavailable" }]);
      expect(await digest()).toMatchObject({ status: "failed", error: "model unavailable" });
      expect((await answer(digestRoute)).ok).toBe(true);
      expect(await digest()).toMatchObject({ status: "generating", error: null });
    });

    it("still answers when even the failure cannot be recorded", async () => {
      m.synthesize.mockRejectedValueOnce("odd");
      race.before(/update "digests"/, new Error("gone"));
      expect(await (await ask(digestRoute)).json()).toEqual({ ok: false, error: "odd" });
      expect(console.error).toHaveBeenCalledWith("[cron/daily-digest] could not record failure:", expect.any(Error));
    });

    it("does not undo a person's decision when it fails", async () => {
      m.synthesize.mockImplementationOnce(async () => { await db.update(digests).set({ status: "rejected" }); throw new Error("late"); });
      expect((await ask(digestRoute)).status).toBe(500);
      expect((await digest()).status).toBe("rejected");
    });

    it("leaves a running day alone, and takes over one that crashed", async () => {
      await addDigest();
      expect((await answer(digestRoute)).skipped).toContain("already generating");
      await db.update(digests).set({ updatedAt: old });
      expect((await answer(digestRoute)).ok).toBe(true);
      expect((await digest()).error).toContain("reclaimed");
    });

    it("never repeats research for a day that moved on", async () => {
      await addDigest({ status: "pending_review" });
      expect((await answer(digestRoute)).skipped).toContain("already past research (status: pending_review)");
    });

    it("lets only one of two runs win", async () => {
      await addDigest({ updatedAt: old });
      race.before(/update "digests"/, `update ${SCHEMA}.digests set updated_at = now()`);
      expect((await answer(digestRoute)).skipped).toContain("lost the race to reclaim");
      await db.update(digests).set({ status: "failed" });
      race.before(/update "digests"/, `update ${SCHEMA}.digests set status = 'generating'`);
      expect((await answer(digestRoute)).skipped).toContain("lost the race to retry");
      race.before(/^select .* from "digests"/, `delete from ${SCHEMA}.digests`);
      expect((await answer(digestRoute)).skipped).toContain("was removed");
      expect(m.synthesize).not.toHaveBeenCalled();
    });
  });

  describe("writing", () => {
    it("writes, checks, and holds a draft it cannot prove", async () => {
      const { id } = await addDigest({ status: "failed" });
      await addRun(id);
      await db.insert(stockQuotes).values([{ date: DATE, ticker: "NVDA", percentChange: 3, twelvedataData: { c: 1 } }, { date: DATE, ticker: "AMD" }]);
      expect(await answer(writeRoute)).toEqual({
        ok: true, kind: "daily_brief", date: DATE, digestId: id, resumedFromCheckpoint: false, title: draft.title, storiesCount: 3, published: false, held: NOTHING_PROVED,
        review: { groundingViolations: 0, voiceViolations: 1, readsAsGenericAiContent: false, verdict: "Fine" },
      });
      expect(m.write.mock.calls[0][0]).toMatchObject({ date: DATE, findings: [finding], stockQuotes: [{ ticker: "NVDA", crossChecked: true }, { ticker: "AMD", crossChecked: false }] });
      expect(await digest()).toMatchObject({ status: "pending_review", dailyDraft: draft, draftVersion: 1, reviewReport: verdict, reviewedContentHash: factualContentHash(draft), dailyPublished: null, emailHtml: null, error: NOTHING_PROVED });
      expect(m.expire).not.toHaveBeenCalled();
      expect((await answer(writeRoute)).skipped).toContain("already past writing");
    });

    /** What the research read: all but one address from the web, and that one from our own feeds. */
    const addEvidence = async (digestId: number) => {
      const [own, ...web] = collectDailySourceUrls(draft);
      const [{ id }] = await db.insert(items).values({ type: "news", title: "Ours", summary: null, url: own, urlHash: "own", source: "S", sourceSlug: "s" }).returning();
      const page = (address: string) => ({ url: address, title: "Page", content: "Up to 32k tokens.", rawContent: null, score: 1 });
      // The same page can come back from two searches.
      await addRun(digestId, [finding], { tavily: [{ query: "a", results: web.map(page) }, { query: "b", results: [page(web[0])] }], recentItemIds: [id] });
    };

    it("publishes a brief that passes, with no reviewer's name on it", async () => {
      const { id } = await addDigest();
      await addEvidence(id);
      expect(await answer(writeRoute)).toMatchObject({ ok: true, published: true, leftOut: 0 });
      expect(await digest()).toMatchObject({ status: "published", dailyPublished: draft, publishedAt: expect.any(Date), reviewedBy: null, myTakeConfirmedBy: null, newsletterStatus: null, emailHtml: null, error: null });
      expect(m.expire).toHaveBeenCalledWith(["daily-briefs"], expect.arrayContaining(["/", "/daily", `/daily/${DATE}`]));
      expect(m.submitUrls).toHaveBeenCalledOnce();
      expect((await answer(writeRoute)).skipped).toContain("status: published");
    });

    it("publishes from web pages alone", async () => {
      const { id } = await addDigest();
      const results = collectDailySourceUrls(draft).map((address) => ({ url: address, title: "Page", content: "Up to 32k tokens." }));
      await addRun(id, [finding], { tavily: [{ results }], recentItemIds: [] });
      expect(await answer(writeRoute)).toMatchObject({ published: true });
    });

    it("holds a brief that rests on pages from unknown sites", async () => {
      const { id } = await addDigest();
      const elsewhere: DailyBriefDraft = JSON.parse(JSON.stringify(draft).replaceAll("https://openai.com/", "https://x.dev/").replaceAll("https://anthropic.com/", "https://x.dev/"));
      m.write.mockResolvedValue(elsewhere);
      await addRun(id, [finding], { tavily: [{ results: collectDailySourceUrls(elsewhere).map((address) => ({ url: address, title: "Page", content: "Up to 32k tokens." })) }], recentItemIds: [] });
      expect(await answer(writeRoute)).toMatchObject({ published: false, held: expect.stringContaining("Only 1 of 3 stories passed") });
    });

    it("publishes nothing while AI writing is switched off", async () => {
      const { id } = await addDigest();
      await addEvidence(id);
      await db.insert(siteSettings).values({ key: "explanations", enabled: false });
      expect(await answer(writeRoute)).toMatchObject({ published: false, held: "AI writing is switched off." });
      expect(await digest()).toMatchObject({ status: "pending_review", dailyPublished: null, publishedAt: null });
    });

    it("does not pay for writing twice when the check fails", async () => {
      const { id } = await addDigest();
      await addRun(id);
      m.review.mockRejectedValueOnce(new Error("review timed out"));
      expect((await ask(writeRoute)).status).toBe(500);
      expect(await digest()).toMatchObject({ status: "failed", error: "review timed out", dailyDraft: draft });
      expect(await answer(writeRoute)).toMatchObject({ ok: true, resumedFromCheckpoint: true });
      expect(m.write).toHaveBeenCalledOnce();
    });

    it("says why there is nothing to write", async () => {
      expect((await answer(writeRoute)).skipped).toContain("no digest exists");
      const { id } = await addDigest();
      expect((await answer(writeRoute)).skipped).toContain("research not yet done");
      await addRun(id, []);
      expect((await answer(writeRoute)).skipped).toContain("zero findings");
      await db.update(researchRuns).set({ findings: [{ title: 1 }] });
      expect((await answer(writeRoute)).skipped).toContain("failed schema validation");
      await db.update(researchRuns).set({ findings: [finding] });
      for (const [status, reason] of [["rejected", "rejected by human review"], ["approved", "status: approved"], ["published", "status: published"]] as const) {
        await db.update(digests).set({ status });
        expect((await answer(writeRoute)).skipped).toContain(reason);
      }
      expect(m.write).not.toHaveBeenCalled();
    });

    it("refuses a day with two different drafts, whatever its status", async () => {
      for (const status of ["published", "rejected", "failed"] as const) {
        await db.delete(digests);
        await addDigest({ status, blogPostSlug: "old", dailyDraft: draft });
        const response = await ask(writeRoute);
        expect([response.status, (await response.json()).error]).toEqual([500, expect.stringContaining("both a legacy blog post and a structured")]);
      }
    });

    it("leaves a running write alone, and takes over one that crashed", async () => {
      const { id } = await addDigest({ status: "writing" });
      await addRun(id);
      expect((await answer(writeRoute)).skipped).toContain("already writing");
      await db.update(digests).set({ updatedAt: old });
      race.before(/update "digests"/, `update ${SCHEMA}.digests set updated_at = now()`);
      expect((await answer(writeRoute)).skipped).toContain("lost the race to reclaim");
      await db.update(digests).set({ updatedAt: old });
      expect((await answer(writeRoute)).ok).toBe(true);
    });

    it("stops when a person acts while it is working", async () => {
      const { id } = await addDigest();
      await addRun(id);
      const reject = `update ${SCHEMA}.digests set status = 'rejected'`;
      race.before(/update "digests"/, reject);
      expect((await answer(writeRoute)).skipped).toContain("lost the race to claim");
      await db.update(digests).set({ status: "generating" });
      race.before(/update "digests" set "email_html"/, reject);
      expect((await answer(writeRoute)).error).toContain("checkpointing");
      expect((await digest()).status).toBe("rejected");
      await db.update(digests).set({ status: "generating" });
      race.before(/update "digests" set "status" = \$1, "email_html"/, reject);
      expect((await answer(writeRoute)).error).toContain("finishing the Daily Brief");
      expect((await digest()).status).toBe("rejected");
    });

    it("still answers when the failure cannot be recorded", async () => {
      const { id } = await addDigest();
      await addRun(id);
      m.write.mockImplementation(async () => { race.before(/update "digests"/, new Error("gone")); throw new Error("no answer"); });
      expect((await answer(writeRoute)).error).toBe("no answer");
      expect(console.error).toHaveBeenCalledWith("[cron/daily-write] could not record failure:", expect.any(Error));
    });
  });

  describe("drafts from the old writer", () => {
    const addPost = (more: Partial<typeof posts.$inferInsert> = {}) => db.insert(posts).values({ slug: "old", title: "Old post", pillar: "none", body: "Three plain words", ...more });

    it("finishes the check without writing again", async () => {
      const { id } = await addDigest({ status: "failed", blogPostSlug: "old" });
      await addRun(id);
      await addPost({ tags: null as never });
      expect(await answer(writeRoute)).toMatchObject({ ok: true, slug: "old", wordCount: 3, pillarSlug: null, highlightsCount: 1 });
      expect(m.reviewLegacy.mock.calls[0][0].draft).toMatchObject({ dek: "", tldr: "", keyFacts: [], relevantTickers: [], tags: [], emailHighlights: [{ title: "A release", oneLiner: "A source describes it.", url: "https://openai.com/a" }] });
      const row = await digest();
      expect(row).toMatchObject({ status: "pending_review", reviewReport: verdict });
      expect(row.emailHtml).toContain("/blog/old");
      expect(m.write).not.toHaveBeenCalled();

      await db.update(digests).set({ status: "failed" });
      expect((await answer(writeRoute)).skipped).toContain("already written and reviewed");
    });

    it("carries over everything the post has", async () => {
      const { id } = await addDigest({ status: "failed", blogPostSlug: "old" });
      await addRun(id);
      const extra = { dek: "Dek", tldr: "Short", keyFacts: ["f"], relevantTickers: ["NVDA"], tags: ["t"], pillar: "mcp", diagram: { type: "sequence" as const, title: "D", steps: [] } };
      await addPost(extra);
      const { pillar, ...rest } = extra;
      await answer(writeRoute);
      expect(m.reviewLegacy.mock.calls[0][0].draft).toMatchObject({ ...rest, pillarSlug: pillar });
    });

    it("fails when the post or its text is gone, or claims to be first-hand", async () => {
      const { id } = await addDigest({ status: "failed", blogPostSlug: "old" });
      await addRun(id);
      expect((await answer(writeRoute)).error).toContain("no such post/body exists");
      await addPost({ body: null });
      expect((await answer(writeRoute)).error).toContain("no such post/body exists");
      await db.update(posts).set({ body: "I tested this in production for a week." });
      expect((await ask(writeRoute)).status).toBe(500);
      expect(m.reviewLegacy).not.toHaveBeenCalled();
    });
  });

  describe("ranking", () => {
    it("lowers older items, and leaves very old ones alone", async () => {
      const row = (slug: string, hours: number) => ({ type: "news" as const, title: slug, url: `https://x.dev/${slug}`, urlHash: slug, source: "S", sourceSlug: "s", sourceWeight: 3, points: 5, score: -1, firstSeen: new Date(Date.now() - hours * HOUR) });
      await db.insert(items).values([row("new", 1), row("older", 30), row("ancient", 24 * 61), row("future", -5)]);
      expect(await answer(rankRoute)).toMatchObject({ ok: true, rescored: 3, windowDays: 60 });
      const score = Object.fromEntries((await db.select().from(items)).map((item) => [item.title, item.score]));
      expect(score.new).toBeCloseTo(7 / 3 ** 1.8, 2);
      expect(score.older).toBeLessThan(score.new);
      expect(score.future).toBeCloseTo(7 / 2 ** 1.8, 2);
      expect(score.ancient).toBe(-1);
      expect(m.revalidateTag).toHaveBeenCalledTimes(2);
    });
  });
});
