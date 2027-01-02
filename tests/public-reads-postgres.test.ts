import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { digests, items, posts, repurposeJobs, siteSettings, submissions, type NewItem } from "@/db/schema";
import { makeDailyBrief } from "@/tests/daily-fixtures";

/** Every public read except stories, against real Postgres in a schema of its own. */
const SCHEMA = "read_tests";
const TABLES = ["posts", "digests", "items", "repurpose_jobs", "submissions"];
const m = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const url = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dread_tests,public` : undefined;
  if (url) process.env.DATABASE_URL = url;
  return { url, cache: vi.fn(), files: {} as Record<string, string> };
});
vi.mock("next/cache", () => ({
  // What Next's cache does to a value: Dates become strings.
  unstable_cache: (read: () => Promise<unknown>, ...rest: unknown[]) => async () => {
    m.cache(...rest);
    return JSON.parse(JSON.stringify(await read()));
  },
}));
// Outside Next's bundler React's cache() does not deduplicate; make that explicit.
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: (fn: unknown) => fn }));
vi.mock("node:fs", async (original) => {
  const actual = await original<typeof import("node:fs")>();
  return {
    ...actual,
    readdirSync: vi.fn(() => Object.keys(m.files)),
    readFileSync: (path: string, ...rest: []) => m.files[String(path).split("/").pop()!] ?? actual.readFileSync(path, ...rest),
  };
});
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb), shouldFailOnDatabaseError: vi.fn(() => false) };
});

import { readdirSync } from "node:fs";
import { getAllActiveArchiveDates, getArchiveCalendarData, getArchiveDay, getArchiveIndex } from "@/lib/content/archive";
import { getAdjacentPosts, getAllPosts, getPost, getPostsByPillar, getStoredPost, getPublishedPosts, getPublishedWritingPosts, isPublished } from "@/lib/content/blog";
import { getPostDistribution, getPostRow, setDistribution, syncPost } from "@/lib/content/sync";
import { getCuratedAiAdminQueue, getCuratedAiCorpus } from "@/lib/curated-ai-queries";
import { getDailyBriefArchive, getDailyBriefByDate, getLatestDailyBrief } from "@/lib/daily-queries";
import { EXPLANATIONS_SETTING } from "@/lib/explanations";
import { DATA_CACHE_SECONDS } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { getActiveDates, getFeed, getFeedCounts, getItem, getItemsForDate, getPendingDigests, getPendingItems, getRepurposeQueue, getSubmissions } from "@/lib/queries";

const at = (day: number, hour = 18) => new Date(Date.UTC(2026, 7, day, hour));
const post = (slug: string, day: number, more: Partial<typeof posts.$inferInsert> = {}): typeof posts.$inferInsert => ({
  slug, title: `Post ${slug}`, dek: "Dek.", pillar: "mcp", publishedAt: at(day), body: "Body text.", draft: false, format: "article",
  origin: "human", sourceStatus: "primary", testedStatus: "not_tested", authenticityStatus: "verified", tags: ["rag"],
  reviewedBy: "R", reviewedAt: at(day), ...more,
});
let n = 0;
const item = (more: Partial<NewItem> = {}): NewItem => ({
  type: "oss", status: "approved", title: `Item ${++n}`, url: `https://s.dev/${n}`, urlHash: `${n}`.padStart(64, "0"), source: "S", sourceSlug: "s",
  sourceWeight: 2, score: n, firstSeen: at(10), publishedAt: at(9), ...more,
});
const mdx = (fields: Record<string, string>, body: string) =>
  `---\n${Object.entries({ title: "From a file", dek: "Dek.", pillar: "mcp", date: "2026-08-21", format: "article", origin: "human", sourceStatus: "primary",
    testedStatus: "not_tested", authenticityStatus: "verified", draft: "false", reviewedBy: "R", reviewedAt: "2026-08-21", ...fields })
    .map(([key, value]) => `${key}: ${value}`).join("\n")}\n---\n${body}`;
const neighbours = async (slug: string) => Object.values(await getAdjacentPosts(slug)).map((entry) => entry?.slug ?? null);
const slugs = (list: { slug: string }[]) => list.map((entry) => entry.slug);

(m.url ? describe : describe.skip)("public reads on PostgreSQL", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = new Pool({ connectionString: m.url });
    await pool.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA};
      ${TABLES.map((table) => `create table ${SCHEMA}.${table} (like public.${table} including all);`).join("\n")}`);
  });
  beforeEach(async () => {
    await pool.query(`truncate ${TABLES.map((table) => `${SCHEMA}.${table}`).join(", ")}`);
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("PUBLIC_RESEARCH_ENABLED", "true");
    vi.mocked(shouldFailOnDatabaseError).mockReturnValue(false);
    m.files = {};
    m.cache.mockClear();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  afterAll(async () => {
    await pool.query(`drop schema if exists ${SCHEMA} cascade`);
    await pool.end();
  });

  it("keeps every public read for a day, so an idle site lets the database sleep", async () => {
    await getDb().insert(posts).values(post("a", 1));
    await Promise.all([getPost("a"), getAllPosts(), getAdjacentPosts("a"), getPostDistribution("a"), getArchiveIndex(), getFeed(), getLatestDailyBrief(),
      getDailyBriefByDate("2026-08-25"), getDailyBriefArchive(), getCuratedAiCorpus()]);
    const keys = m.cache.mock.calls.map(([key]) => key.slice(0, 2).join("/"));
    for (const key of ["posts/slug", "posts/all", "posts/navigation", "posts/distribution", "archive/digest-dates", "daily/latest", "daily/date", "daily/archive"]) expect(keys).toContain(key);
    for (const [, options] of m.cache.mock.calls) {
      expect(options.revalidate).toBe(DATA_CACHE_SECONDS);
      expect(options.tags).toHaveLength(1);
    }
    expect(DATA_CACHE_SECONDS).toBe(86_400);
    // Scripts have no Next cache.
    vi.stubEnv("NEXT_RUNTIME", "");
    m.cache.mockClear();
    expect((await getPost("a"))?.slug).toBe("a");
    expect(m.cache).not.toHaveBeenCalled();
  });

  it("merges files and rows, newest first, with real dates after caching", async () => {
    m.files = { "from-file.mdx": mdx({}, "File body."), "notes.txt": "ignored" };
    await getDb().insert(posts).values([
      post("newest", 25, { tldr: "Short.", keyFacts: ["One"], relevantTickers: ["NVDA"], diagram: { type: "sequence", title: "T", steps: [{ label: "a", detail: "b" }, { label: "c", detail: "d" }] } }),
      post("oldest", 1, { pillar: "eval-first", canonical: "https://a.dev/x" }),
      post("machine", 20, { origin: "ai_generated" }),
      post("pending", 22, { draft: true, authenticityStatus: "pending", reviewedBy: null, reviewedAt: null, publishedAt: null }),
      post("mirror", 23, { body: null }),
    ]);
    const published = await getPublishedPosts();
    expect(slugs(published)).toEqual(["newest", "from-file", "machine", "oldest"]);
    expect(published.every((entry) => entry.date instanceof Date && isPublished(entry))).toBe(true);
    expect(published[0]).toMatchObject({ tldr: "Short.", keyFacts: ["One"], relevantTickers: ["NVDA"], source: "db", readingMinutes: 1, diagram: { type: "sequence" } });
    expect(slugs(await getPublishedWritingPosts())).toEqual(["newest", "from-file", "oldest"]);
    expect(slugs(await getAllPosts())).toContain("pending"); // Tests preview drafts, as local authoring does.
    expect(slugs(await getPostsByPillar("eval-first"))).toEqual(["oldest"]);
    expect(await getPost("from-file")).toMatchObject({ source: "mdx", body: expect.stringContaining("File body.") });
    expect(await getPost("mirror")).toBeNull();

    expect(await neighbours("from-file")).toEqual(["newest", "oldest"]);
    expect(await neighbours("oldest")).toEqual(["from-file", null]);
    expect(await neighbours("machine")).toEqual([null, null]);
    expect(await neighbours("missing")).toEqual([null, null]);
  });

  it("warns about invented experience in a draft and refuses to publish it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const claim = "I tested this in production last week.";
    const draft = { origin: "ai_generated", draft: "true", authenticityStatus: "pending" };
    m.files = { "draft.mdx": mdx(draft, claim), "clean.mdx": mdx(draft, "Sources say so.") };
    expect(await getPost("draft")).not.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await getPost("clean")).not.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    m.files = { "live.mdx": mdx({ origin: "ai_generated" }, claim) };
    await expect(getPost("live")).rejects.toThrow("claims first-hand work");

    const rows = { origin: "ai_generated" as const, body: claim };
    await getDb().insert(posts).values([
      post("db-draft", 1, { ...rows, draft: true, authenticityStatus: "pending" }), post("db-live", 2, rows),
      post("db-clean", 3, { origin: "ai_generated", draft: true, authenticityStatus: "pending" }),
      post("bad-canonical", 4, { canonical: "javascript:alert(1)" }), post("bad-facts", 5, { keyFacts: [""] }), post("BAD SLUG", 6), post("", 7),
      post("blank-signature", 8, { reviewedBy: "   " }),
    ]);
    m.files = {};
    expect(slugs(await getAllPosts())).toEqual(["db-clean", "db-draft"]);
    expect(await neighbours("db-clean")).toEqual([null, null]);
    const text = warn.mock.calls.flat().join("\n");
    for (const part of ["posts/db-draft (draft)", "posts/db-live", "must use http", "posts/bad-facts", "(unknown slug)", "valid human review signature"]) expect(text).toContain(part);
  });

  it("hides drafts in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    const { isVisible } = await import("@/lib/content/blog");
    const signed = { draft: false, origin: "human", authenticityStatus: "verified", reviewedBy: "R", reviewedAt: at(1) } as const;
    expect([isVisible(signed), isVisible({ ...signed, draft: true })]).toEqual([true, false]);
  });

  it("reads the stored copy, not the cached one, for code that acts on a post", async () => {
    m.files = { "from-file.mdx": mdx({}, "x") };
    await getDb().insert(posts).values(post("a", 1));
    m.cache.mockClear();
    expect((await getStoredPost("a"))?.slug).toBe("a");
    expect((await getStoredPost("from-file"))?.source).toBe("mdx");
    expect(await getStoredPost("missing")).toBeNull();
    expect(m.cache).not.toHaveBeenCalled();
  });

  it("dates the archive by digest day, and only shows visible posts", async () => {
    m.files = { "from-file.mdx": mdx({}, "x") };
    await getDb().insert(posts).values([post("daily", 27), post("also", 21)]);
    await getDb().insert(digests).values([
      { date: "2026-08-25", blogPostSlug: "daily" }, { date: "2026-08-21", blogPostSlug: "also" }, { date: "2026-08-20" }, { date: "2026-08-19", blogPostSlug: "gone" },
    ]);
    await getDb().insert(items).values([item(), item({ publishedAt: null }), item({ status: "pending", publishedAt: at(3) })]);
    const index = await getArchiveIndex();
    expect(index.map((day) => [day.date, slugs(day.posts)])).toEqual([["2026-08-25", ["daily"]], ["2026-08-21", ["also", "from-file"]]]);
    const { activeDates, postDates } = await getArchiveCalendarData();
    expect([...activeDates].sort()).toEqual(["2026-08-09", "2026-08-10", "2026-08-21", "2026-08-25"]);
    expect([...postDates].sort()).toEqual(["2026-08-21", "2026-08-25"]);
    expect(await getAllActiveArchiveDates()).toEqual(activeDates);
    expect(await getArchiveDay("2026-08-25")).toMatchObject({ posts: [{ slug: "daily" }], items: [] });
    expect((await getArchiveDay("2026-08-10"))?.items).toHaveLength(1);
    expect(await getArchiveDay("2026-08-01")).toBeNull();
    expect(await getArchiveDay("nope")).toBeNull();
  });

  it("reads public items only, and returns dates after caching", async () => {
    const [first, second] = await getDb().insert(items).values([item({ rankedAt: at(11) }), item({ publishedAt: null }), item({ status: "pending" }), item({ type: "news" })]).returning();
    const hot = await getFeed();
    expect(hot.items.map((row) => row.id)).toEqual([second.id, first.id]);
    expect(hot.items[1]).toMatchObject({ firstSeen: at(10), publishedAt: at(9), rankedAt: at(11) });
    expect((await getFeed({ type: "oss", sort: "new", limit: 1 })).items[0].id).toBe(second.id);
    expect((await getItem(first.id))?.id).toBe(first.id);
    expect(await getItem(999_999)).toBeNull();
    expect(await getFeedCounts()).toEqual({ news: 0, model: 0, oss: 2 });
    expect(await getActiveDates()).toEqual(new Set(["2026-08-09", "2026-08-10"]));
    expect((await getItemsForDate("2026-08-09")).items.map((row) => row.id)).toEqual([first.id]);
    vi.stubEnv("PUBLIC_RESEARCH_ENABLED", "");
    expect((await getFeed({ type: "oss" })).items).toEqual([]);
  });

  it("lists admin work queues", async () => {
    await getDb().insert(items).values(item({ status: "pending" }));
    await getDb().insert(digests).values([{ date: "2026-08-25", status: "pending_review" }, { date: "2026-08-24" }]);
    await getDb().insert(repurposeJobs).values({ postSlug: "p", platform: "x", draft: "d" });
    await getDb().insert(submissions).values({ url: "https://a.dev", title: "T", type: "news" });
    expect((await getPendingItems()).items).toHaveLength(1);
    expect((await getPendingDigests()).digests).toHaveLength(1);
    expect((await getRepurposeQueue()).jobs).toHaveLength(1);
    expect((await getSubmissions()).submissions).toHaveLength(1);
  });

  it("serves valid Daily Briefs and reports broken ones without hiding the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const brief = (date: string, ok = true) => ({ date, status: "published" as const, publishedAt: at(25), reviewedBy: "R", dailyPublished: ok ? makeDailyBrief({ date, myTake: "A take." }) : { broken: true } });
    expect(await getLatestDailyBrief()).toEqual({ brief: null, error: null });
    await getDb().insert(digests).values([brief("2026-08-26", false), brief("2026-08-25"), brief("2026-08-24")]);
    expect(await getLatestDailyBrief()).toMatchObject({ brief: { date: "2026-08-25", publishedAt: at(25) }, error: "1 published Daily Brief snapshot failed validation" });
    expect((await getDailyBriefByDate("2026-08-24")).brief?.date).toBe("2026-08-24");
    expect(await getDailyBriefByDate("2026-08-01")).toEqual({ brief: null, error: null });
    expect(await getDailyBriefByDate("nope")).toEqual({ brief: null, error: null });
    await getDb().insert(digests).values(brief("2026-08-27", false));
    expect(await getDailyBriefArchive()).toMatchObject({ briefs: [{ date: "2026-08-25" }, { date: "2026-08-24" }], error: "2 published Daily Brief snapshots failed validation" });
  });

  it("hides briefs nobody read while AI writing is switched off", async () => {
    const values = { status: "published" as const, publishedAt: at(25) };
    await getDb().insert(digests).values([
      { ...values, date: "2026-08-25", dailyPublished: makeDailyBrief({ date: "2026-08-25", myTake: "" }) },
      { ...values, date: "2026-08-24", reviewedBy: "R", dailyPublished: makeDailyBrief({ date: "2026-08-24" }) },
    ]);
    const shown = async () => (await getDailyBriefArchive()).briefs.map(({ date, reviewed }) => [date, reviewed]);
    expect(await shown()).toEqual([["2026-08-25", false], ["2026-08-24", true]]);
    await getDb().insert(siteSettings).values({ key: EXPLANATIONS_SETTING, enabled: false });
    expect(await shown()).toEqual([["2026-08-24", true]]);
    await getDb().update(siteSettings).set({ enabled: true });
    expect(await shown()).toHaveLength(2);
    await getDb().delete(siteSettings);
  });

  it("mirrors a post once, and merges distribution links into the stored copy", async () => {
    m.files = { "from-file.mdx": mdx({}, "x"), "linked.mdx": mdx({ canonical: "https://a.dev/x" }, "x") };
    for (const slug of ["from-file", "linked"]) await syncPost((await getPost(slug))!);
    const again = await syncPost((await getPost("from-file"))!);
    expect((await getPostRow("from-file"))?.id).toBe(again.id);
    expect(await getPostRow("missing")).toBeNull();
    expect(await getPostDistribution("missing")).toBeNull();
    m.cache.mockClear();
    await setDistribution("from-file", "x", "https://x.com/1");
    expect(await setDistribution("from-file", "linkedin", "https://linkedin.com/1")).toEqual({ x: "https://x.com/1", linkedin: "https://linkedin.com/1" });
    expect(m.cache).not.toHaveBeenCalled(); // Merging into a cached copy could lose a link.
    expect(await setDistribution("missing", "x", "https://x.com/1")).toEqual({ x: "https://x.com/1" });
  });

  it("reports an outage, and lets builds and cached pages fail instead of publishing it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(readdirSync).mockImplementationOnce(() => { throw new Error("no folder"); });
    vi.mocked(getDb).mockImplementation(() => { throw new Error("down"); });
    expect(await getAllPosts()).toEqual([]);
    expect(await getArchiveIndex()).toEqual([]);
    expect(await getAdjacentPosts("a")).toEqual({ newer: null, older: null });
    expect(await getPostRow("a")).toBeNull();
    expect(await getPostDistribution("a")).toBeNull();
    expect(await getItem(1)).toBeNull();
    expect(await getFeedCounts()).toEqual({ news: 0, model: 0, oss: 0 });
    expect(await getActiveDates()).toEqual(new Set());
    const guarded = [getLatestDailyBrief, () => getDailyBriefByDate("2026-08-25"), getDailyBriefArchive, getCuratedAiCorpus, getCuratedAiAdminQueue];
    for (const read of [...guarded, getFeed, () => getItemsForDate("2026-08-25"), getPendingItems, getRepurposeQueue, getPendingDigests, getSubmissions]) {
      expect((await read()).error).toBe("down");
    }
    vi.mocked(getDb).mockImplementation(() => { throw "text"; });
    for (const read of [getFeed, getLatestDailyBrief, getCuratedAiCorpus]) expect((await read()).error).toBe("text");
    vi.mocked(shouldFailOnDatabaseError).mockReturnValue(true);
    for (const read of [...guarded, getAllPosts, getArchiveIndex, () => getAdjacentPosts("a"), () => getPost("a")]) await expect(read()).rejects.toBe("text");
    vi.mocked(getDb).mockReset();
  });
});
