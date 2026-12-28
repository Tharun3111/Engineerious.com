// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CoverageView, StoryView, TimeBasis } from "@/lib/stories";
import type { AdminStory, StoryFeed as Feed } from "@/lib/story-queries";

const m = vi.hoisted(() => ({
  feed: { stories: [], hasMore: false, error: null } as unknown as Feed,
  story: { story: null, error: null } as { story: unknown; error: string | null },
  getStories: vi.fn(),
  explanation: null as unknown,
  paper: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  useRouter: () => ({ refresh: m.refresh }),
}));
vi.mock("@/lib/story-queries", () => ({
  getStories: (query: unknown) => { m.getStories(query); return Promise.resolve(m.feed); },
  getStory: () => Promise.resolve(m.story),
}));

vi.mock("@/lib/paper-queries", () => ({ getPaper: m.paper }));
vi.mock("@/lib/explanation-queries", () => ({ getExplanation: () => Promise.resolve(m.explanation) }));

import NewsPage, { generateMetadata as newsMetadata } from "@/app/news/page";
import StoryPage, { generateMetadata as storyMetadata, storyJsonLd } from "@/app/news/[slug]/page";
import { CoverageTimeline } from "@/components/CoverageTimeline";
import { coverageLine, StoryCard } from "@/components/StoryCard";
import { ScrollToCurrent } from "@/components/ScrollToCurrent";
import { StoryQueue } from "@/components/StoryQueue";
import { makeExplanation } from "@/tests/explanation-fixtures";
import { makePaper, makeSummary } from "@/tests/listing-fixtures";

const coverage = (id: number, publisher: string, minute: number, more: Partial<CoverageView> = {}): CoverageView => ({
  id, publisher, title: `${publisher} headline`, url: `https://${publisher.toLowerCase()}.dev/${id}`, isPrimary: false,
  publishedAt: new Date(Date.UTC(2026, 11, 23, 9, minute)).toISOString(), discussion: null, timeBasis: "published", ...more,
});
function story(overrides: Partial<StoryView> = {}): StoryView {
  const reports = overrides.coverage ?? [coverage(1, "Alpha", 0), coverage(2, "Beta", 75, { isPrimary: true, discussion: "https://news.ycombinator.com/item?id=1" })];
  return {
    id: 1, slug: "big-story-01234567", title: "Big story", excerpt: "What it says.", topics: ["models", "retired-topic"],
    publisherCount: reports.length, firstPublishedAt: reports[0].publishedAt, lastPublishedAt: reports[reports.length - 1].publishedAt,
    lead: reports[0], coverage: reports, ...overrides,
  };
}
const single = () => story({ id: 2, slug: "solo-89abcdef", title: "Solo", excerpt: null, topics: [], coverage: [coverage(3, "Gamma", 0)] });
const news = async (params: Record<string, string | string[]> = {}) =>
  renderToStaticMarkup(await NewsPage({ searchParams: Promise.resolve(params) }));
const page = async () => renderToStaticMarkup(await StoryPage({ params: Promise.resolve({ slug: "x" }) }));

beforeEach(() => {
  m.feed = { stories: [story(), single()], hasMore: false, error: null };
  m.story = { story: story(), error: null };
  m.explanation = null;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("a story about a paper", () => {
  const about = () => story({ coverage: [coverage(1, "Alpha", 0), coverage(2, "arXiv", 5, { url: "https://arxiv.org/abs/2612.00001v2" })] });
  it("links to the paper page, and says whether it has a plain summary", async () => {
    m.story = { story: about(), error: null };
    m.paper.mockResolvedValue({ paper: makePaper("2612.00001", { summary: makeSummary() }), error: null });
    expect(await page()).toMatch(/href="\/papers\/2612\.00001"[^>]*>Read the paper in plain words/);
    expect(m.paper).toHaveBeenCalledWith("2612.00001");
    m.paper.mockResolvedValue({ paper: makePaper(), error: null });
    expect(await page()).toContain("See the paper behind this story");
    m.paper.mockResolvedValue({ paper: null, error: null });
    expect(await page()).not.toContain("/papers/");
  });
  it("does not look for one otherwise", async () => {
    await page();
    expect(m.paper).not.toHaveBeenCalled();
  });
});

describe("news page", () => {
  it("shows one card per story and marks the current filter", async () => {
    const html = await news();
    expect(html).toContain('data-feed-state="ok"');
    expect(html).toContain('href="/news/big-story-01234567"');
    expect(html).not.toContain("More stories");
    expect(m.getStories).toHaveBeenCalledWith({ topic: undefined, sort: "hot", limit: 25, offset: 0 });
  });

  it("carries topic and sort through paging", async () => {
    m.feed = { ...m.feed, hasMore: true };
    const html = await news({ topic: "models", sort: "new", page: "2" });
    expect(m.getStories).toHaveBeenCalledWith({ topic: "models", sort: "new", limit: 24, offset: 24 });
    expect(html).toContain('href="/news?topic=models&amp;sort=new&amp;page=3"');
    expect(html).toContain('href="/news?topic=models&amp;sort=new"');
    expect(html).toContain('href="/news?topic=agents&amp;sort=new"');
  });

  it.each([
    [{ page: "0" }, 0], [{ page: "-1" }, 0], [{ page: "2.5" }, 0], [{ page: "abc" }, 0], [{ page: ["2", "3"] }, 0], [{ page: "999" }, 19 * 25],
    [{ topic: "drop table", sort: "sideways" }, 0], [{ topic: ["models", "agents"] }, 0],
  ])("treats %j as a safe request", async (params, offset) => {
    m.feed = { ...m.feed, hasMore: true };
    const html = await news(params as Record<string, string | string[]>);
    expect(m.getStories).toHaveBeenCalledWith({ topic: undefined, sort: "hot", limit: 25, offset });
    expect(html.includes("More stories")).toBe(offset === 0);
  });

  it("explains each empty and failed state differently", async () => {
    m.feed = { stories: [], hasMore: false, error: null };
    expect(await news()).toContain("No stories yet.");
    expect(await news({ topic: "policy" })).toContain("No stories about policy and law");
    expect(await news({ page: "3" })).toContain("There are no more stories");
    m.feed = { ...m.feed, error: "secret db detail" };
    const html = await news();
    expect(html).toContain('data-feed-state="error"');
    expect(html).not.toContain("secret db detail");
  });

  it("indexes topic pages but not reordered or later ones", async () => {
    const meta = (params: Record<string, string>) => newsMetadata({ searchParams: Promise.resolve(params) });
    expect(await meta({})).toMatchObject({ title: "AI news today", alternates: { canonical: "/news" } });
    expect((await meta({})).robots).toBeUndefined();
    expect(await meta({ topic: "agents" })).toMatchObject({ title: "AI news today: Agents", alternates: { canonical: "/news?topic=agents" } });
    expect(await meta({ page: "2" })).toMatchObject({ title: "AI news today, page 2", alternates: { canonical: "/news?page=2" } });
    expect(await meta({ topic: "agents", sort: "new", page: "2" })).toMatchObject({ title: "Newest AI news: Agents, page 2", alternates: { canonical: "/news?topic=agents" } });
    for (const params of [{ sort: "new" }, { page: "2" }] as Record<string, string>[]) expect((await meta(params)).robots).toEqual({ index: false, follow: true });
  });
});

describe("a row that scrolls sideways", () => {
  it("opens with the current link in view, when there is one", () => {
    const place = vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(300);
    render(<><ScrollToCurrent label="Topics" className="x"><a href="/a">A</a><a href="/b" aria-current="true">B</a></ScrollToCurrent><ScrollToCurrent label="None" className="x"><a href="/a">A</a></ScrollToCurrent></>);
    expect(["Topics", "None"].map((name) => screen.getByRole("navigation", { name }).scrollLeft)).toEqual([280, 0]);
    place.mockRestore();
  });
});

describe("story page", () => {
  it("credits the excerpt and shows every source in order", async () => {
    const html = await page();
    expect(html).toContain("Excerpt from Alpha");
    expect(html).toContain("Who reported it, in order");
    expect(html.indexOf("Alpha headline")).toBeLessThan(html.indexOf("Beta headline"));
    expect(html).toContain("+1h 15m");
    expect(html).toContain("Original source");
    expect(html).toContain("Discussion on Hacker News");
    expect(html).toContain('href="/news?topic=models"');
    expect(html).not.toContain("retired-topic");
    expect(html).toContain("More on models");
    expect(m.getStories).toHaveBeenCalledWith({ topic: "models", limit: 4 });
  });

  it("is plain about a single source with no excerpt, topics or related stories", async () => {
    m.story = { story: single(), error: null };
    m.feed = { stories: [single()], hasMore: false, error: null };
    const html = await page();
    expect(html).toContain("We have found one report so far");
    expect(html).not.toContain("Excerpt from");
    expect(html).not.toContain('aria-label="Topics"');
    expect(html).not.toContain("related-title");
    m.feed = { stories: [story()], hasMore: false, error: null };
    expect(await page()).toContain("More AI news</h2>");
  });

  it("replaces the excerpt with a labelled explanation, and always takes reports", async () => {
    expect(await page()).toContain("Report a problem");
    m.explanation = makeExplanation(story());
    const html = await page();
    expect(html).toContain("AI-generated");
    expect(html).not.toContain("Excerpt from");
    expect(html).toContain("Report a problem");
  });

  it("separates a missing story from an outage", async () => {
    m.story = { story: null, error: null };
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
    m.story = { story: null, error: "secret db detail" };
    const html = await page();
    expect(html).toContain("This story could not load");
    expect(html).not.toContain("secret db detail");
  });

  it("lets search engines index only stories with several publishers", async () => {
    const meta = () => storyMetadata({ params: Promise.resolve({ slug: "x" }) });
    expect(await meta()).toMatchObject({ title: "Big story", description: "What it says.", robots: { index: true }, alternates: { canonical: "/news/big-story-01234567" } });
    m.story = { story: single(), error: null };
    expect(await meta()).toMatchObject({ description: "1 report on this story, gathered in one place.", robots: { index: false, follow: true } });
    m.story = { story: story({ excerpt: null }), error: null };
    expect((await meta()).description).toMatch(/^2 reports/);
    m.story = { story: null, error: null };
    expect(await meta()).toMatchObject({ robots: { index: false, follow: false } });
    m.story = { story: null, error: "down" };
    expect(await meta()).toEqual({ title: "AI news" });
    expect(storyJsonLd(story(), "https://x.dev/").itemListElement[2].item).toBe("https://x.dev/news/big-story-01234567");
  });
});

describe("cards and timeline", () => {
  it.each([
    [["Alpha"], "Alpha"], [["Alpha", "Alpha"], "Alpha"], [["Alpha", "Beta"], "Alpha and Beta"],
    [["Alpha", "Beta", "Gamma"], "Alpha, Beta and Gamma"], [["Alpha", "Beta", "Gamma", "Delta", "Eta"], "Alpha, Beta, Gamma and 2 more"],
  ])("names %j as %j", (names, line) => {
    expect(coverageLine(story({ coverage: names.map((name, i) => coverage(i, name, i)) }))).toBe(line);
  });

  it("escapes feed text", () => {
    const html = renderToStaticMarkup(<StoryCard story={story({ title: "<script>x</script>", excerpt: "<img onerror=1>" })} lead />);
    expect(html).not.toMatch(/<script|<img/);
  });

  it("leaves the share image to the story's own opengraph-image file", async () => {
    const meta = await storyMetadata({ params: Promise.resolve({ slug: "x" }) });
    expect(meta.openGraph).not.toHaveProperty("images");
    expect(meta.twitter).not.toHaveProperty("images");
  });

  it("claims a gap only between two known publish times", () => {
    const timeline = (first: TimeBasis, second: TimeBasis) =>
      renderToStaticMarkup(<CoverageTimeline story={story({ coverage: [coverage(1, "Alpha", 0, { timeBasis: first }), coverage(2, "Beta", 75, { timeBasis: second })] })} />);
    expect(timeline("published", "published")).toContain("+1h 15m");
    for (const html of [timeline("shared", "published"), timeline("published", "shared")]) {
      expect(html).toContain("Shared on Hacker News");
      expect(html).not.toContain("+1h");
    }
    expect(timeline("published", "found")).toContain("Found ");
  });

  it("opens sources safely and omits a zero gap", () => {
    const html = renderToStaticMarkup(<CoverageTimeline story={single()} />);
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).not.toContain("+0");
  });
});

describe("admin story queue", () => {
  const rows: AdminStory[] = [
    { id: 1, slug: "a", title: "Shown", publisherCount: 1, hidden: false, explanation: "shown" },
    { id: 2, slug: "b", title: "Gone", publisherCount: 3, hidden: true, explanation: "hidden" },
    { id: 3, slug: "c", title: "Plain", publisherCount: 1, hidden: false, explanation: null },
  ];
  const fetchMock = vi.fn();
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

  it("hides and restores, one request at a time", async () => {
    render(<StoryQueue stories={rows} emptyMessage="" />);
    let release!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    fireEvent.click(screen.getByRole("button", { name: "Hide Shown" }));
    expect((screen.getByRole("button", { name: "Restore Gone" }) as HTMLButtonElement).disabled).toBe(true);
    release(new Response("{}"));
    await waitFor(() => expect(m.refresh).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ id: 1, action: "hide" });

    fetchMock.mockResolvedValueOnce(new Response("{}"));
    fireEvent.click(screen.getByRole("button", { name: "Restore Gone" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ id: 2, action: "restore" });
  });

  it("hides and restores the AI text on its own", async () => {
    render(<StoryQueue stories={rows} emptyMessage="" />);
    expect(screen.queryByRole("button", { name: /AI text on Plain/ })).toBeNull();
    for (const [name, body] of [["Hide the AI text on Shown", { storyId: 1, action: "hide" }], ["Restore the AI text on Gone", { storyId: 2, action: "restore" }]] as const) {
      fetchMock.mockResolvedValueOnce(new Response("{}"));
      const button = await screen.findByRole("button", { name });
      await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(button);
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      expect(fetchMock.mock.lastCall![0]).toBe("/api/admin/explanations");
      expect(JSON.parse(fetchMock.mock.lastCall![1].body)).toEqual(body);
      await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    }
  });

  it.each([
    [() => Promise.resolve(new Response('{"error":"No such story"}', { status: 404 })), "No such story"],
    [() => Promise.resolve(new Response("<html>", { status: 500, statusText: "Oops" })), "500 Oops"],
    [() => Promise.reject(new Error("offline")), "offline"],
    [() => Promise.reject("gone"), "gone"],
  ])("reports failure %#", async (respond, text) => {
    fetchMock.mockImplementationOnce(respond);
    render(<StoryQueue stories={rows} emptyMessage="" />);
    fireEvent.click(screen.getByRole("button", { name: "Hide Shown" }));
    expect((await screen.findByRole("alert")).textContent).toBe(text);
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("says when there is nothing to manage", () => {
    render(<StoryQueue stories={[]} emptyMessage="Nothing here." />);
    expect(screen.getByText("Nothing here.")).toBeTruthy();
  });
});
