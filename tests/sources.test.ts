import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted((): Record<string, string | undefined> => ({}));
vi.mock("@/lib/env", () => ({ env }));

import { allAdapters, modelAdapters, newsAdapters, ossAdapters } from "@/lib/adapters";
import { githubReleasesAdapter, githubSearchAdapter, searchProjects } from "@/lib/adapters/github";
import { hnAlgoliaAdapter } from "@/lib/adapters/hn-algolia";
import { hfPopularAdapter, hfRecentAdapter, hfTrendingAdapter } from "@/lib/adapters/huggingface";
import { newsApiAdapter } from "@/lib/adapters/news-api";
import { productHuntAdapter } from "@/lib/adapters/producthunt";
import { gatherResearch, RESEARCH_QUERIES } from "@/lib/adapters/tavily";
import { canonicalizeUrl, hostname, urlHash } from "@/lib/dedupe";
import { submitUrls } from "@/lib/indexnow";
import { GITHUB_TOPICS, GITHUB_TRACKED_REPOS } from "@/lib/sources";
import { isoDate, longDate, timeAgo, toChicagoDate, todayChicago } from "@/lib/time";

const reply = vi.fn<(url: URL, init: RequestInit) => unknown>(() => ({}));
const request = (call = 0) => ({ url: reply.mock.calls[call][0], init: reply.mock.calls[call][1], headers: new Headers(reply.mock.calls[call][1].headers) });

beforeEach(() => {
  for (const key of Object.keys(env)) delete env[key];
  reply.mockReset().mockReturnValue({});
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init: RequestInit) => {
    const result = reply(new URL(url), init);
    return result instanceof Response ? result : Response.json(result);
  }));
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const down = () => new Response("busy", { status: 503, statusText: "Unavailable" });

describe("adapter registry", () => {
  it("gives every adapter its own name, and leaves licensed sources off by default", () => {
    const all = allAdapters();
    expect(all).toHaveLength(newsAdapters().length + modelAdapters().length + ossAdapters().length);
    expect(new Set(all.map(({ slug }) => slug)).size).toBe(all.length);
    expect(all.filter((adapter) => !adapter.enabled()).map(({ slug }) => slug).sort()).toEqual(["news-api", "producthunt"]);
  });

  it("gives every request a time limit, so one silent source cannot hold up a run", async () => {
    Object.assign(env, { newsApiKey: "k", newsApiProvider: "currents", productHuntToken: "t", tavilyApiKey: "t" });
    reply.mockImplementation((url) => (/huggingface|releases/.test(url.href) ? [] : {}));
    const adapters = [hnAlgoliaAdapter, hfRecentAdapter, githubSearchAdapter, githubReleasesAdapter, newsApiAdapter, productHuntAdapter];
    for (const adapter of adapters) await adapter.fetch();
    await gatherResearch(["q"]);
    expect(new Set(reply.mock.calls.map(([url]) => url.host)).size).toBe(6);
    for (const [url, init] of reply.mock.calls) expect(init.signal, url.href).toBeInstanceOf(AbortSignal);
  });
});

describe("Hacker News", () => {
  const hit = (more: object) => ({ objectID: "7", title: " A ", url: "https://www.lab.dev/a", author: "ann", points: 12, num_comments: 3, created_at: "2026-12-24T00:00:00Z", ...more });

  it("keeps linked posts, and names the site they link to", async () => {
    reply.mockReturnValueOnce({ hits: [hit({}), hit({ url: null }), hit({ title: null }), hit({ url: "not a url", points: null })] });
    const items = await hnAlgoliaAdapter.fetch();
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ title: "A", source: "lab.dev", points: 12, publishedAt: new Date("2026-12-24T00:00:00Z"), raw: { comments: 3, discussion: "https://news.ycombinator.com/item?id=7" } });
    expect(items[1]).toMatchObject({ source: "Hacker News", points: 0 });
    expect(hnAlgoliaAdapter.enabled()).toBe(true);
  });

  it("reports an outage", async () => {
    reply.mockReturnValue(down());
    await expect(hnAlgoliaAdapter.fetch()).rejects.toThrow("HN Algolia AI: 503 Unavailable");
  });
});

describe("Hugging Face", () => {
  it("lists used models with their organisation, and drops unsuitable ones", async () => {
    env.hfToken = "hf";
    reply.mockReturnValue([
      { id: "lab/one", downloads: 900, likes: 4, pipeline_tag: "text-generation", tags: ["a", "b", "c", "d"], lastModified: "2026-12-24T00:00:00Z", author: "ann" },
      { id: "solo", downloads: 500 }, { id: "lab/unused" }, { id: "lab/nsfw-mix", downloads: 9_000 },
    ]);
    const items = await hfRecentAdapter.fetch();
    expect(items).toMatchObject([
      { title: "lab/one", url: "https://huggingface.co/lab/one", summary: "text-generation · a · b · c", source: "lab", author: "ann", points: 4, publishedAt: new Date("2026-12-24T00:00:00Z") },
      { title: "solo", summary: null, source: "Hugging Face", author: "Hugging Face", points: 0, publishedAt: null },
    ]);
    expect(request().headers.get("authorization")).toBe("Bearer hf");
    expect((await hfPopularAdapter.fetch()).map(({ sourceSlug }) => sourceSlug)).toEqual(Array(3).fill("huggingface-popular"));
    expect(await hfTrendingAdapter.fetch()).toHaveLength(3);
  });

  it("fails loudly, except for the undocumented trending list", async () => {
    reply.mockImplementation(down);
    await expect(hfPopularAdapter.fetch()).rejects.toThrow("Hugging Face /api/models: 503 Unavailable");
    expect(await hfTrendingAdapter.fetch()).toEqual([]);
    expect(request().headers.get("authorization")).toBeNull();
  });
});

describe("GitHub", () => {
  const repo = (more: object = {}) => ({
    id: 1, full_name: "acme/one", html_url: "https://github.com/acme/one", description: "  Runs\n agents ", stargazers_count: 1_000, language: "Go",
    created_at: "2026-12-01T00:00:00Z", pushed_at: "2026-12-24T00:00:00Z", license: { spdx_id: "MIT" }, owner: { login: "acme" }, topics: ["agents"], ...more,
  });

  it("asks once per topic and shortens descriptions", async () => {
    env.githubToken = "gh";
    reply.mockReturnValueOnce({ items: [repo(), repo({ description: null, stargazers_count: 0 }), repo({ description: " \n " }), repo({ description: "word ".repeat(100) })] });
    const items = await githubSearchAdapter.fetch();
    expect(reply).toHaveBeenCalledTimes(GITHUB_TOPICS.length);
    expect(items.map(({ summary, points }) => [summary?.slice(0, 11), points])).toEqual([["Runs agents", 30], [undefined, 0], [undefined, 30], ["word word w", 30]]);
    expect(items[3].summary!.length).toBeLessThanOrEqual(280);
    expect(items[3].summary).toMatch(/word…$/);
    expect(request().headers.get("authorization")).toBe("Bearer gh");
  });

  it("says when the request allowance has run out", async () => {
    reply.mockReturnValueOnce(new Response("", { status: 403, statusText: "Forbidden", headers: { "x-ratelimit-remaining": "0" } })).mockReturnValueOnce(down());
    await expect(githubSearchAdapter.fetch()).rejects.toThrow(/403 Forbidden \(rate limit exhausted\)$/);
    await expect(githubSearchAdapter.fetch()).rejects.toThrow(/503 Unavailable$/);
  });

  it("merges both project searches, keeping one copy of each", async () => {
    reply.mockReturnValueOnce({ items: [repo(), repo({ id: 2, description: null, topics: undefined, license: null })] }).mockReturnValueOnce({ items: [repo({ stargazers_count: 1_001 })] });
    const found = await searchProjects(new Date("2026-12-25T00:00:00Z"));
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({ id: 1, stars: 1_001, description: "Runs agents", license: "MIT" });
    expect(found[1]).toMatchObject({ id: 2, description: null, topics: [], license: null });
    expect(request().url.searchParams.get("q")).toContain("pushed:>=2026-11-25");
    await expect(searchProjects(new Date())).rejects.toThrow("GitHub returned no projects");
  });

  it("lists releases, survives one dead repository, and skips drafts", async () => {
    const release = (more: object = {}) => ({ html_url: "https://github.com/r", name: null, tag_name: "b123", body: " New\n things ", draft: false, prerelease: false, published_at: "2026-12-24T00:00:00Z", author: { login: "bot" }, ...more });
    reply.mockReturnValue([]).mockReturnValueOnce(down()).mockReturnValueOnce([release(), release({ draft: true }), release({ body: null, author: null, published_at: null })]);
    const items = await githubReleasesAdapter.fetch();
    const [, second] = GITHUB_TRACKED_REPOS;
    expect(items).toMatchObject([
      { title: `${second} b123`, summary: "New things", author: "bot", raw: { feedText: "New things" } },
      { summary: null, author: second.split("/")[0], publishedAt: null, raw: { feedText: undefined } },
    ]);
    expect(reply).toHaveBeenCalledTimes(GITHUB_TRACKED_REPOS.length);
    expect(githubSearchAdapter.enabled() && githubReleasesAdapter.enabled()).toBe(true);
  });
});

describe("optional news API", () => {
  const cases = {
    newsdata: { host: "newsdata.io", body: { results: [{ title: " A ", link: "https://www.a.dev/1", description: "d", source_id: "a", creator: ["Ann"], pubDate: "2026-12-24 10:00:00" }, { title: "B", link: "https://www.b.dev/1" }, { title: "no link" }, { link: "https://c.dev" }] } },
    currents: { host: "api.currentsapi.services", body: { news: [{ title: " A ", url: "https://www.a.dev/1", description: "d", author: "Ann", published: "2026-12-24T10:00:00Z" }, { title: "B", url: "https://www.b.dev/1" }, { title: "no link" }, { url: "https://c.dev" }] } },
    apitube: { host: "api.apitube.io", body: { results: [{ title: " A ", href: "https://www.a.dev/1", description: "d", source: { domain: "a.dev" }, author: { name: "Ann" }, published_at: "2026-12-24T10:00:00Z" }, { title: "B", href: "https://www.b.dev/1" }, { title: "no link" }, { href: "https://c.dev" }] } },
  };

  it.each(Object.entries(cases))("reads %s", async (provider, { host, body }) => {
    Object.assign(env, { newsApiKey: "k", newsApiProvider: provider.toUpperCase() });
    expect(newsApiAdapter.enabled()).toBe(true);
    reply.mockReturnValueOnce(body);
    expect(await newsApiAdapter.fetch()).toMatchObject([
      { title: "A", summary: "d", author: "Ann", publishedAt: new Date("2026-12-24T10:00:00Z"), raw: { provider } }, { title: "B", source: "b.dev", summary: null, author: null, publishedAt: null },
    ]);
    expect(request().url.host).toBe(host);
    expect(await newsApiAdapter.fetch()).toEqual([]);
    reply.mockReturnValueOnce(down());
    await expect(newsApiAdapter.fetch()).rejects.toThrow(`news-api ${host}: 503`);
  });

  it.each([[{}], [{ newsApiKey: "k" }], [{ newsApiKey: "k", newsApiProvider: "newsapi.org" }], [{ newsApiProvider: "currents" }]])("stays off for %j", async (settings) => {
    Object.assign(env, settings);
    expect(newsApiAdapter.enabled()).toBe(false);
    expect(await newsApiAdapter.fetch()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Product Hunt", () => {
  const node = { id: "1", name: "Tool", tagline: "t", url: "https://ph.dev/p", website: "https://tool.dev", votesCount: 9, createdAt: "2026-12-24T00:00:00Z", user: { username: "ann" } };

  it("does nothing without a token", async () => {
    expect(productHuntAdapter.enabled()).toBe(false);
    expect(await productHuntAdapter.fetch()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("links to the maker's site, and reports both kinds of error", async () => {
    env.productHuntToken = "ph";
    reply.mockReturnValueOnce({ data: { posts: { edges: [{ node }, { node: { ...node, website: null, user: null } }] } } }).mockReturnValueOnce({}).mockReturnValueOnce({ errors: [{ message: "bad token" }] }).mockReturnValueOnce(down());
    expect(await productHuntAdapter.fetch()).toMatchObject([{ url: "https://tool.dev", author: "ann", points: 9 }, { url: "https://ph.dev/p", author: null }]);
    expect(await productHuntAdapter.fetch()).toEqual([]);
    await expect(productHuntAdapter.fetch()).rejects.toThrow("Product Hunt: bad token");
    await expect(productHuntAdapter.fetch()).rejects.toThrow("Product Hunt: 503");
  });
});

describe("Tavily research", () => {
  it("needs a key", async () => {
    expect(await gatherResearch()).toEqual({ gathered: [], creditsUsed: 0, errors: ["Tavily is not configured"] });
  });

  it("keeps what worked, counts only that, and never exceeds 15 searches", async () => {
    env.tavilyApiKey = "t";
    const result = { url: "https://openai.com/a", title: "A", content: "c", score: 0.9 };
    vi.mocked(fetch).mockRejectedValueOnce("socket closed");
    reply.mockReturnValueOnce({ results: [result, { ...result, raw_content: "full" }] }).mockReturnValueOnce(down()).mockReturnValue({});
    const { gathered, creditsUsed, errors } = await gatherResearch(Array.from({ length: 20 }, (_, i) => `q${i}`));
    expect(fetch).toHaveBeenCalledTimes(15);
    expect(creditsUsed).toBe(13);
    expect(gathered[0]).toEqual({ query: "q1", results: [{ ...result, rawContent: null }, { ...result, rawContent: "full" }] });
    expect(errors).toEqual(["socket closed", 'Tavily search "q2": 503 busy']);
    expect((await gatherResearch()).creditsUsed).toBe(RESEARCH_QUERIES.length);
  });

  it("asks trusted publishers for the last two days, and keeps five pages that are really theirs", async () => {
    vi.useFakeTimers({ now: new Date("2027-01-01T09:30:00Z") });
    env.tavilyApiKey = "t";
    const page = (url: string) => ({ url, title: "A", content: "c", score: 1 });
    reply.mockReturnValueOnce({ results: [page("https://community.openai.com/t/1"), ...Array.from({ length: 7 }, (_, i) => page(`https://openai.com/${i}`))] });
    const { gathered } = await gatherResearch(["q"]);
    expect(gathered[0].results.map(({ url }) => url)).toEqual([0, 1, 2, 3, 4].map((i) => `https://openai.com/${i}`));
    expect(JSON.parse(String(request().init.body))).toMatchObject({ start_date: "2026-12-30", include_domains: expect.arrayContaining(["openai.com", "reuters.com"]) });
  });
});

describe("addresses", () => {
  it("treats copies of one link as the same, and different pages as different", () => {
    const same = ["http://www.Lab.dev/a/?utm_source=x&b=2&a=1#top", "https://lab.dev/a?a=1&b=2&ref=hn&fbclid=9", " https://lab.dev/a//?b=2&a=1 "];
    expect(new Set(same.map(urlHash)).size).toBe(1);
    expect(urlHash("https://lab.dev/a?a=1")).not.toBe(urlHash("https://lab.dev/a?a=2"));
    expect([canonicalizeUrl("https://lab.dev/"), canonicalizeUrl(" not a url "), hostname("https://www.lab.dev/x"), hostname("nope")]).toEqual(["https://lab.dev/", "not a url", "lab.dev", ""]);
  });
});

describe("dates", () => {
  it("describes age in words", () => {
    const now = new Date("2026-12-25T00:00:00Z");
    const ago = (seconds: number) => timeAgo(new Date(now.getTime() - seconds * 1000), now);
    expect([-60, 59, 60, 7_199, 7_200, 86_400, 30 * 86_400, 364 * 86_400, 800 * 86_400].map(ago)).toEqual([
      "just now", "just now", "1 minute ago", "1 hour ago", "2 hours ago", "1 day ago", "1 month ago", "12 months ago", "2 years ago",
    ]);
    expect([timeAgo(null), timeAgo("2026-12-24T00:00:00Z", now)]).toEqual(["unknown", "1 day ago"]);
  });

  it("writes calendar dates, in Chicago time where the pipeline needs it", () => {
    expect([isoDate(null), isoDate("2026-12-25T23:00:00Z"), isoDate(new Date(0))]).toEqual(["", "2026-12-25", "1970-01-01"]);
    expect([longDate(undefined), longDate("2026-12-25"), longDate(new Date(0))]).toEqual(["", "December 25, 2026", "January 1, 1970"]);
    expect([toChicagoDate(new Date("2026-07-01T04:59:00Z")), toChicagoDate(new Date("2026-12-01T05:59:00Z"))]).toEqual(["2026-06-30", "2026-11-30"]);
    vi.useFakeTimers({ now: new Date("2026-12-25T05:00:00Z") });
    expect(todayChicago()).toBe("2026-12-24");
  });
});

describe("IndexNow", () => {
  it("does nothing without a key or addresses", async () => {
    await submitUrls(["https://x.dev/a"]);
    env.indexNowKey = "k";
    await submitUrls([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends the addresses, and never throws", async () => {
    Object.assign(env, { indexNowKey: "k", siteUrl: "https://x.dev/" });
    await submitUrls(["https://x.dev/a"]);
    expect(JSON.parse(request().init.body as string)).toEqual({ host: "x.dev", key: "k", keyLocation: "https://x.dev/k.txt", urlList: ["https://x.dev/a"] });
    expect(console.error).not.toHaveBeenCalled();
    reply.mockReturnValueOnce(down());
    await submitUrls(["https://x.dev/a"]);
    vi.mocked(fetch).mockRejectedValueOnce("offline");
    await submitUrls(["https://x.dev/a"]);
    env.siteUrl = "not a url";
    await submitUrls(["https://x.dev/a"]);
    expect(vi.mocked(console.error).mock.calls.map((call) => call.join(" "))).toEqual(["[indexnow] submit failed: 503 busy", "[indexnow] submit failed: offline", expect.stringContaining("Invalid URL")]);
  });
});
