import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ posts: vi.fn(), days: vi.fn(), daily: vi.fn(), curated: vi.fn(), handbook: vi.fn(), stories: vi.fn(), models: vi.fn(), papers: vi.fn(), repos: vi.fn(), reader: vi.fn(), env: { siteUrl: "https://x.dev/" } }));
vi.mock("@/lib/env", async (original) => ({ env: Object.assign(m.env, { ...(await original<typeof import("@/lib/env")>()).env, ...m.env }) }));
vi.mock("@/lib/content/blog", () => ({ getPublishedWritingPosts: m.posts }));
vi.mock("@/lib/content/archive", () => ({ getArchiveIndex: m.days }));
vi.mock("@/lib/daily-queries", () => ({ getDailyBriefArchive: m.daily }));
vi.mock("@/lib/explanation-queries", () => ({ getEditionList: async () => ({ editions: [], error: null }) }));
vi.mock("@/lib/curated-ai-queries", () => ({ getCuratedAiCorpus: m.curated }));
vi.mock("@/lib/model-queries", async (original) => ({ ...(await original<typeof import("@/lib/model-queries")>()), getModels: m.models }));
vi.mock("@/lib/paper-queries", () => ({ getPapers: m.papers }));
vi.mock("@/lib/reader-feed-queries", () => ({ getReaderFeed: m.reader }));
vi.mock("@/lib/repo-queries", () => ({ getRepos: m.repos }));
vi.mock("@/lib/story-queries", () => ({ getStorySitemap: m.stories }));
vi.mock("@/lib/handbook", async (original) => ({ ...(await original<typeof import("@/lib/handbook")>()), getPublishedHandbookEntries: m.handbook }));

import sitemap, { buildAiSitemapEntries } from "@/app/sitemap";
import * as topics from "@/lib/topics";
import { makeStory } from "@/tests/explanation-fixtures";
import { makePaper, makeRepo, makeSummary } from "@/tests/listing-fixtures";
import { makeModel } from "@/tests/model-fixtures";

const day = (n: number) => new Date(Date.UTC(2026, 7, n));
const urls = async () => (await sitemap()).map((entry) => entry.url.replace("https://x.dev", ""));

beforeEach(() => {
  vi.restoreAllMocks();
  m.posts.mockResolvedValue([]);
  m.days.mockResolvedValue([]);
  m.daily.mockResolvedValue({ briefs: [] });
  m.curated.mockResolvedValue({ signals: [] });
  m.handbook.mockReturnValue([]);
  m.stories.mockResolvedValue([]);
  m.models.mockResolvedValue({ models: [], error: null });
  m.papers.mockResolvedValue({ papers: [], error: null });
  m.repos.mockResolvedValue({ repos: [], checkedAt: null, error: null });
  m.reader.mockResolvedValue({ feed: { createdAt: "2026-12-25T00:00:00Z", entries: [] }, error: null });
});

describe("sitemap", () => {
  it("lists only pages with something on them", async () => {
    const list = await urls();
    expect(list).toContain("/about");
    for (const path of ["/news", "/models", "/daily", "/ai", "/papers", "/open-source", "/blog", "/archive"]) expect(list, path).not.toContain(path);
  });

  it("adds stories, posts, and archive days with their real dates", async () => {
    m.stories.mockResolvedValue([{ slug: "b-01234567", lastPublishedAt: day(9).toISOString() }, { slug: "a-01234567", lastPublishedAt: day(8).toISOString() }]);
    const post = (slug: string, n: number) => ({ slug, date: day(n), tags: [], draft: false, authenticityStatus: "pending", origin: "human" });
    m.posts.mockResolvedValue([post("new", 5), post("old", 4)]);
    m.days.mockResolvedValue([{ date: "2026-08-05", posts: [post("old", 4), post("new", 5)] }, { date: "2026-08-01", posts: [] }]);
    const entries = new Map((await sitemap()).map((entry) => [entry.url.replace("https://x.dev", ""), entry.lastModified]));
    expect(entries.get("/news")).toEqual(day(9));
    expect(entries.get("/news/a-01234567")).toEqual(day(8));
    expect(entries.get("/blog")).toEqual(day(5));
    expect(entries.get("/archive/2026-08-05")).toEqual(day(5));
    expect(entries.has("/archive/2026-08-01")).toBe(true);
    expect(entries.get("/archive/2026-08-01")).toBeUndefined();
    expect(new Set(entries.keys()).size).toBe((await sitemap()).length);
  });

  it("adds models worth a visit, and fails rather than dropping them in an outage", async () => {
    m.models.mockResolvedValue({ models: [makeModel("gpt-9"), makeModel("gone", { status: "retired" })], error: null });
    const list = await urls();
    expect(list).toEqual(expect.arrayContaining(["/models", "/models/cost", "/models/gpt-9"]));
    expect(list).not.toContain("/models/gone");
    expect(m.models).toHaveBeenCalledWith({ keepLastGood: true });
    m.models.mockResolvedValue({ models: [makeModel("open-1", { priceInput: null, priceOutput: null })], error: null });
    expect(await urls()).not.toContain("/models/cost");
  });

  it("adds papers we explain and the project list", async () => {
    m.papers.mockResolvedValue({ papers: [makePaper("2612.00001", { summary: makeSummary() }), makePaper("2612.00002")], error: null });
    m.repos.mockResolvedValue({ repos: [makeRepo()], checkedAt: null, error: null });
    const list = await urls();
    expect(list).toEqual(expect.arrayContaining(["/papers", "/papers/2612.00001", "/open-source"]));
    expect(list).not.toContain("/papers/2612.00002");
    for (const read of [m.papers, m.repos]) expect(read).toHaveBeenCalledWith({ keepLastGood: true });
  });

  it("adds role pages once enough stories are explained for them", async () => {
    expect(await urls()).not.toContain("/for/engineer");
    const notes = { engineers: "E", leaders: "L", everyone: "P" };
    m.reader.mockResolvedValue({ feed: { createdAt: "2026-12-25T00:00:00Z", entries: [1, 2, 3].map((id) => ({ story: makeStory(id), rankWeight: 5, notes })) }, error: null });
    expect(await urls()).toEqual(expect.arrayContaining(["/for/engineer", "/for/tech-lead", "/for/manager", "/for/curious"]));
    expect(await urls()).not.toContain("/you");
    expect(m.reader).toHaveBeenCalledWith({ keepLastGood: true });
  });

  it("still publishes when the handbook cannot be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const cause of [new Error("bad file"), "bad file"]) {
      m.handbook.mockImplementationOnce(() => { throw cause; });
      expect(await urls()).toContain("/about");
      expect(log).toHaveBeenLastCalledWith("[sitemap] Handbook unavailable: bad file");
    }
  });

  it("omits an AI section or topic that has no activity date", () => {
    const signals = [{ topicSlugs: ["agents" as const], curatedAt: day(3).toISOString() }];
    const active = topics.getActiveTopics([], signals, []);
    vi.spyOn(topics, "getActiveTopics").mockReturnValueOnce([{ ...active[0], latestActivityAt: null }]);
    expect(buildAiSitemapEntries("s", [], signals).map((entry) => entry.url)).toEqual(["s/ai"]);
    vi.spyOn(topics, "latestAiActivityAt").mockReturnValueOnce(null);
    expect(buildAiSitemapEntries("s", [], signals)).toEqual([]);
  });
});
