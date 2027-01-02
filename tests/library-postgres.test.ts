import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SCHEMA = "library_tests";
const url = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const scoped = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dlibrary_tests,public` : undefined;
  if (scoped) process.env.DATABASE_URL = scoped;
  return scoped;
});
const complete = vi.hoisted(() => vi.fn());
vi.mock("@/lib/llm", () => ({ complete, PRAGMATIC_PRACTITIONER: "voice" }));
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb) };
});

import { digests, posts, repurposeJobs, stockQuotes } from "@/db/schema";
import type { BlogPost } from "@/lib/content/blog";
import { getDb } from "@/lib/db";
import { getNewsletterQueue, parseNewsletterQueueRow } from "@/lib/newsletter-queries";
import { repurpose } from "@/lib/repurpose";
import { getNotableStockMoves, getStockStripQuotes } from "@/lib/stocks";
import { makeDailyBrief } from "@/tests/daily-fixtures";

const outage = (cause: unknown) => vi.mocked(getDb).mockImplementationOnce(() => { throw cause; });

describe.skipIf(!url)("library reads and writes", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    await pool.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA}`);
    for (const table of ["digests", "stock_quotes", "posts", "repurpose_jobs"]) await pool.query(`create table ${SCHEMA}.${table} (like public.${table} including all)`);
  });
  beforeEach(async () => {
    await pool.query("truncate digests, stock_quotes, posts, repurpose_jobs");
    complete.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterAll(async () => {
    await pool.query(`drop schema ${SCHEMA} cascade`);
    await pool.end();
  });

  it("shows the day's large stock moves, biggest first", async () => {
    await getDb().insert(stockQuotes).values([
      { date: "2026-12-25", ticker: "A", percentChange: 2 }, { date: "2026-12-25", ticker: "B", percentChange: -9, twelvedataData: { x: 1 }, flagged: true, flagReason: "why" },
      { date: "2026-12-25", ticker: "C", percentChange: 1.9 }, { date: "2026-12-25", ticker: "D" }, { date: "2026-12-24", ticker: "A", percentChange: 50 },
    ]);
    expect(await getNotableStockMoves("2026-12-25")).toMatchObject([{ ticker: "B", percentChange: -9, crossChecked: true, flagged: true, flagReason: "why" }, { ticker: "A", percentChange: 2, crossChecked: false }]);
    outage(new Error("down"));
    expect(await getNotableStockMoves("2026-12-25")).toEqual([]);
  });

  it("shows a post the prices of the day it was researched, not published", async () => {
    await getDb().insert(digests).values({ date: "2026-12-20", blogPostSlug: "a-post", publishedAt: new Date("2026-12-25T00:00:00Z") });
    await getDb().insert(stockQuotes).values([{ date: "2026-12-20", ticker: "A", percentChange: 1 }, { date: "2026-12-20", ticker: "B", percentChange: 3 }, { date: "2026-12-25", ticker: "A", percentChange: 7 }]);
    expect(await getStockStripQuotes("a-post", ["A"])).toEqual([{ ticker: "A", percentChange: 1 }]);
    expect([await getStockStripQuotes("a-post", []), await getStockStripQuotes("other", ["A"])]).toEqual([[], []]);
    outage(new Error("down"));
    expect(await getStockStripQuotes("a-post", ["A"])).toEqual([]);
  });

  it("queues newsletters for published briefs, and says how many are damaged", async () => {
    const at = new Date("2026-12-25T12:00:00Z");
    const brief = (date: string) => ({ ...makeDailyBrief({ date }) });
    await getDb().insert(digests).values([
      { date: "2026-12-22", status: "published", publishedAt: at, reviewedBy: "R", dailyPublished: brief("2026-12-22") },
      // Published by itself: never offered for email, and not damaged either.
      { date: "2026-12-19", status: "published", publishedAt: at, dailyPublished: { ...brief("2026-12-19"), myTake: "" } },
      { date: "2026-12-23", status: "published", publishedAt: at, reviewedBy: "R", dailyPublished: brief("2026-12-23"), newsletterStatus: "sent", newsletterApprovedAt: at, newsletterClaimedAt: at, emailSentAt: at },
    ]);
    const queue = await getNewsletterQueue();
    expect(queue).toMatchObject({ error: null, newsletters: [{ date: "2026-12-23", newsletterApprovedAt: at.toISOString(), newsletterClaimedAt: at.toISOString(), emailSentAt: at.toISOString() }, { date: "2026-12-22", emailSentAt: null }] });

    await getDb().insert(digests).values({ date: "2026-12-24", newsletterStatus: "draft" });
    expect((await getNewsletterQueue()).error).toBe("1 newsletter candidate failed the published Daily integrity check.");
    await getDb().insert(digests).values({ date: "2026-12-21", status: "published", publishedAt: at, dailyPublished: brief("2026-12-01"), newsletterStatus: "draft" });
    expect((await getNewsletterQueue()).error).toMatch(/^2 newsletter candidates failed/);
    const [row] = await getDb().select().from(digests).where(eq(digests.date, "2026-12-22"));
    expect(parseNewsletterQueueRow({ ...row, dailyPublished: { broken: true } })).toBeNull();
    for (const [cause, error] of [[new Error("down"), "down"], ["odd", "The newsletter queue is unavailable."]]) {
      outage(cause);
      expect(await getNewsletterQueue()).toEqual({ newsletters: [], error });
    }
  });

  it("drafts social copy for review, and never replaces copy a person approved", async () => {
    const post = { slug: "a-post", title: "Title", dek: "Dek", pillar: "mcp", date: new Date(0), body: `start ${"x".repeat(13_000)}` } as BlogPost;
    const jobs = () => getDb().select().from(repurposeJobs).orderBy(repurposeJobs.platform);
    complete.mockResolvedValue("draft one");
    expect(await repurpose(post)).toEqual(["linkedin", "x", "instagram"].map((platform) => ({ platform, ok: true })));
    const { system, prompt } = complete.mock.calls[0][0];
    expect(system).toBe("voice");
    expect(prompt).toContain("/blog/a-post");
    expect(prompt).not.toMatch(/\{\{|x{12001}/);
    expect(await getDb().select().from(posts)).toHaveLength(1);
    expect((await jobs()).map(({ status }) => status)).toEqual(Array(3).fill("pending_review"));

    await getDb().update(repurposeJobs).set({ status: "approved" }).where(eq(repurposeJobs.platform, "x"));
    complete.mockResolvedValue("draft two");
    await repurpose({ ...post, canonical: "https://elsewhere.dev/a" }, ["x", "linkedin"]);
    expect(complete.mock.lastCall![0].prompt).toContain("https://elsewhere.dev/a");
    expect(Object.fromEntries((await jobs()).map(({ platform, draft }) => [platform, draft]))).toEqual({ x: "draft one", linkedin: "draft two", instagram: "draft one" });

    complete.mockResolvedValueOnce("").mockRejectedValueOnce("busy");
    expect(await repurpose(post, ["linkedin", "instagram"])).toEqual([{ platform: "linkedin", ok: false, error: "model returned an empty draft" }, { platform: "instagram", ok: false, error: "busy" }]);
  });
});
