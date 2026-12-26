// @vitest-environment jsdom
import fs from "node:fs";

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeExplanation, makeStory } from "@/tests/explanation-fixtures";
import { makePaper, makeSummary } from "@/tests/listing-fixtures";
import { makeModel, rating } from "@/tests/model-fixtures";

const m = vi.hoisted(() => ({
  stories: vi.fn(), top: vi.fn(), story: vi.fn(), explain: vi.fn(), papers: vi.fn(), paper: vi.fn(), model: vi.fn(), image: vi.fn(), pageview: vi.fn(),
}));
vi.mock("next/og", () => ({ ImageResponse: class { constructor(element: unknown, options: unknown) { m.image(element, options); } } }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("@vercel/analytics", () => ({ pageview: m.pageview }));
vi.mock("@vercel/analytics/next", () => ({ Analytics: () => null }));
vi.mock("@/lib/story-queries", () => ({ getStories: m.stories, getTopStories: m.top, getStory: m.story }));
vi.mock("@/lib/explanation-queries", () => ({ getExplanation: m.explain }));
vi.mock("@/lib/paper-queries", () => ({ getPapers: m.papers, getPaper: m.paper }));
vi.mock("@/lib/model-queries", () => ({ getModel: m.model }));

import RoleImage, { generateStaticParams as roleImages } from "@/app/for/[role]/opengraph-image";
import ModelImage from "@/app/models/[slug]/opengraph-image";
import StoryImage from "@/app/news/[slug]/opengraph-image";
import PaperImage from "@/app/papers/[id]/opengraph-image";
import { dynamicParams, generateStaticParams, GET } from "@/app/rss/[feed]/route";
import { PrivacyAnalytics } from "@/components/PrivacyAnalytics";
import { FEEDS } from "@/lib/feeds";
import { escapeXml } from "@/lib/rss";
import { MAX_RESULTS, searchItems } from "@/lib/search";
import type { SearchItem } from "@/lib/search-index";
import { shareCard } from "@/lib/share-card";
import { EARLIER_VISIT_KEY, isReturnVisit, lastVisitBefore, VISIT_KEY } from "@/lib/visits";

const feed = async (file: string) => {
  const response = await GET(new Request("https://x.dev"), { params: Promise.resolve({ feed: file }) });
  return { status: response.status, headers: response.headers, text: await response.text() };
};

beforeEach(() => {
  m.stories.mockResolvedValue({ stories: [makeStory(1), makeStory(2, { excerpt: null, topics: ["policy"] })], hasMore: false, error: null });
  m.top.mockResolvedValue({ entries: [1, 2].map((id) => ({ story: makeStory(id), rankWeight: 4 })), error: null });
  m.explain.mockImplementation(async (story) => (story.id === 1 ? makeExplanation(story, { leaders: "Costs < fall & rise." }) : null));
  m.papers.mockResolvedValue({ papers: [makePaper("2612.00001", { summary: makeSummary() }), makePaper("2612.00002"), makePaper("2612.00003", { authors: [] })], error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

describe("RSS feeds", () => {
  it("have one address each, for all topics and roles, and 404 elsewhere", async () => {
    const slugs = FEEDS.map(({ slug }) => slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs).toEqual(expect.arrayContaining(["news", "papers", "agents", "policy", "engineer", "tech-lead", "manager", "curious"]));
    expect(dynamicParams).toBe(false);
    expect(generateStaticParams()).toEqual(slugs.map((slug) => ({ feed: `${slug}.xml` })));
    for (const bad of ["news", "nope.xml", "news.xml.xml"]) expect((await feed(bad)).status, bad).toBe(404);
  });

  it("are all well-formed XML that names its own page and address", async () => {
    for (const { slug, title } of FEEDS) {
      const { text, headers } = await feed(`${slug}.xml`);
      const xml = new DOMParser().parseFromString(text, "application/xml");
      expect(xml.querySelector("parsererror"), slug).toBeNull();
      expect(xml.querySelector("channel > title")?.textContent).toBe(title);
      expect(text).toContain(`/rss/${slug}.xml" rel="self"`);
      expect(headers.get("content-type")).toContain("application/rss+xml");
    }
  });

  it("link to our story page with an excerpt and its publishers", async () => {
    const { text } = await feed("policy.xml");
    expect(m.stories).toHaveBeenCalledWith(expect.objectContaining({ topic: "policy", sort: "new", keepLastGood: true }));
    expect(text).toContain("/news/story-1-01234567</link>");
    expect(text).toContain("Excerpt 1. Reported by Outlet 1.");
    expect(text).toContain("<description>Reported by Outlet 2.</description>");
    await feed("news.xml");
    expect(m.stories).toHaveBeenLastCalledWith(expect.objectContaining({ topic: undefined }));
  });

  it("label AI text in role and paper feeds", async () => {
    const manager = (await feed("manager.xml")).text;
    expect(manager).toContain("For leaders (AI-generated): Costs &lt; fall &amp; rise. Reported by Outlet 1.");
    expect(manager).toContain("Excerpt 2. Reported by Outlet 2.");
    const papers = (await feed("papers.xml")).text;
    for (const text of ["AI-generated summary: A new method", "By Ada One, Ben Two.", "By authors named on arXiv."]) expect(papers, text).toContain(text);
  });

  it("answer 503 in an outage, never an empty feed, and do not hide other faults", async () => {
    m.stories.mockResolvedValue({ stories: [], hasMore: false, error: "db password wrong" });
    m.top.mockResolvedValue({ entries: [], error: "down" });
    m.papers.mockResolvedValue({ papers: [], error: "down" });
    for (const file of ["news.xml", "engineer.xml", "papers.xml"]) {
      const { status, text } = await feed(file);
      expect([status, text]).toEqual([503, "This feed could not load. Try again later."]);
    }
    m.stories.mockRejectedValue(new Error("last good page"));
    await expect(feed("news.xml")).rejects.toThrow("last good page");
  });

  it("drop characters XML forbids, and keep tabs, newlines and emoji", () => {
    expect(escapeXml("a\u0000b\u000bc\td\ne 🚀\uffff")).toBe("abc\td\ne 🚀");
  });
});

describe("share images", () => {
  const texts = () => JSON.stringify(m.image.mock.lastCall![0]);
  const slug = (value: string) => ({ params: Promise.resolve({ slug: value }) });

  it("shorten a very long title and expire within the hour", () => {
    shareCard({ badge: "B", kicker: "K", title: "word ".repeat(60).trim(), foot: "F" });
    expect(texts()).toMatch(/word…"/);
    expect(m.image.mock.lastCall![1]).toMatchObject({ width: 1200, height: 630, headers: { "cache-control": "public, max-age=0, s-maxage=3600" } });
  });

  it("describe a story", async () => {
    m.story.mockResolvedValue({ story: makeStory(1, { topics: ["policy", "gone"] }), error: null });
    await StoryImage(slug("x"));
    expect(texts()).toContain("POLICY AND LAW");
    expect(texts()).toContain("Reported by Outlet 1");
    const { coverage: [one] } = makeStory(1);
    m.story.mockResolvedValue({ story: makeStory(2, { coverage: [one, { ...one, id: 9 }] }), error: null });
    await StoryImage(slug("x"));
    expect(texts()).toContain("2 reports in one place");
    expect(texts()).toContain('"STORY"');
  });

  it("describe a model, rated or not", async () => {
    m.model.mockResolvedValue({ model: makeModel("gpt-9", { ratings: { overall: [rating(1_480)] } }), error: null });
    await ModelImage(slug("x"));
    expect(texts()).toMatch(/Rated 1480 · \$[\d.]+ per 1,000 questions/);
    m.model.mockResolvedValue({ model: makeModel("gpt-9", { priceInput: null, priceOutput: null }), error: null });
    await ModelImage(slug("x"));
    expect(texts()).toContain("Not rated yet · no list price");
  });

  it("describe a paper, explained or not", async () => {
    const id = { params: Promise.resolve({ id: "2612.00001" }) };
    m.paper.mockResolvedValue({ paper: makePaper("2612.00001", { summary: makeSummary() }), error: null });
    await PaperImage(id);
    expect(texts()).toContain("IN PLAIN WORDS");
    m.paper.mockResolvedValue({ paper: makePaper("2612.00001", { authors: [] }), error: null });
    await PaperImage(id);
    expect(texts()).toContain("ARXIV 2612.00001");
    expect(texts()).toContain("Authors named on arXiv");
    m.paper.mockResolvedValue({ paper: null, error: null });
    await expect(PaperImage(id)).rejects.toThrow("NEXT_NOT_FOUND");
    m.paper.mockResolvedValue({ paper: null, error: "down" });
    await expect(PaperImage(id)).rejects.toThrow("could not be read");
  });

  it("describe a role, for the four roles only", async () => {
    expect(roleImages()).toHaveLength(4);
    await RoleImage({ params: Promise.resolve({ role: "tech-lead" }) });
    expect(texts()).toContain("AI news for tech leads");
    await expect(RoleImage({ params: Promise.resolve({ role: "boss" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("are missing for a missing page, and fail in an outage", async () => {
    for (const [read, Image] of [[m.story, StoryImage], [m.model, ModelImage]] as const) {
      read.mockResolvedValue({ story: null, model: null, error: null });
      await expect(Image(slug("x"))).rejects.toThrow("NEXT_NOT_FOUND");
      read.mockResolvedValue({ story: null, model: null, error: "down" });
      await expect(Image(slug("x"))).rejects.toThrow("could not be read");
    }
  });
});

describe("search", () => {
  const item = (id: string, title: string, extra: Partial<SearchItem> = {}): SearchItem => ({ id, kind: "story", href: `/${id}`, title, description: "", label: "", keywords: [], ...extra });
  const items = [
    item("a", "New rules for chips", { keywords: ["OpenAI"] }), item("b", "OpenAI ships an agent"), item("c", "Reopenai the case"), item("d", "Café robots", { description: "They serve openair cafes" }), item("e", "Nothing here", { keywords: ["xopenaix"] }),
  ];
  const find = (query: string) => searchItems(items, query).map(({ id }) => id).join("");

  it("puts title matches first, then other fields, in a stable order", () => {
    expect(find("openai")).toBe("bcade");
    expect(find("OPENAI  agent")).toBe("b");
    expect(find("cafe")).toBe("d");
    expect(find("agent rules")).toBe("");
    expect(find("  ")).toBe("abcde");
  });

  it("treats special characters as plain text", () => {
    for (const query of [".*", "(", "\\", "$&"]) expect(find(query), query).toBe("");
    expect(MAX_RESULTS).toBe(50);
  });
});

describe("counting return visits", () => {
  const now = new Date("2026-12-25T10:00:00Z");
  const visit = (last: string | null, optedOut = false) => {
    if (last === null) localStorage.removeItem(VISIT_KEY);
    else localStorage.setItem(VISIT_KEY, last);
    return isReturnVisit({ storage: localStorage, optedOut }, now);
  };

  it("counts a browser once on a later day", () => {
    expect([visit(null), visit("2026-12-25"), visit("2026-12-24"), visit("2027-01-01"), visit("junk")]).toEqual([false, false, true, false, false]);
    expect(localStorage.getItem(VISIT_KEY)).toBe("2026-12-25");
    expect(isReturnVisit({ storage: localStorage, optedOut: false }, now)).toBe(false);
  });

  it("remembers the visit before today, so the calendar can say what was missed", () => {
    expect(lastVisitBefore(localStorage, "2026-12-25")).toBeNull();
    visit("2026-12-20");
    expect([localStorage.getItem(VISIT_KEY), localStorage.getItem(EARLIER_VISIT_KEY)]).toEqual(["2026-12-25", "2026-12-20"]);
    expect(lastVisitBefore(localStorage, "2026-12-25")).toBe("2026-12-20");
    // Read before today was recorded.
    localStorage.setItem(VISIT_KEY, "2026-12-23");
    expect(lastVisitBefore(localStorage, "2026-12-25")).toBe("2026-12-23");
    localStorage.setItem(VISIT_KEY, "junk");
    localStorage.setItem(EARLIER_VISIT_KEY, "2027-01-01");
    expect(lastVisitBefore(localStorage, "2026-12-25")).toBeNull();
    expect(lastVisitBefore({ getItem: () => { throw new Error("blocked"); } }, "2026-12-25")).toBeNull();
  });

  it("neither counts nor remembers a reader who opted out, or whose storage is blocked", () => {
    expect(visit("2026-12-24", true)).toBe(false);
    expect(localStorage.getItem(VISIT_KEY)).toBe("2026-12-24");
    const blocked = { getItem: () => "2026-12-24", setItem: () => { throw new Error("full"); } };
    expect(isReturnVisit({ storage: blocked, optedOut: false }, now)).toBe(false);
  });

  it("sends one plain page view, after the real one", () => {
    vi.useFakeTimers({ now });
    localStorage.setItem(VISIT_KEY, "2026-12-20");
    render(<PrivacyAnalytics />);
    act(() => void vi.advanceTimersByTime(1_999));
    expect(m.pageview).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(m.pageview.mock.calls).toEqual([[{ route: "/-/returning", path: "/-/returning" }]]);
    render(<PrivacyAnalytics />).unmount();
    act(() => void vi.advanceTimersByTime(5_000));
    expect(m.pageview).toHaveBeenCalledOnce();
  });

  it.each([["globalPrivacyControl", true], ["doNotTrack", "1"]])("respects %s", (signal, value) => {
    vi.useFakeTimers({ now });
    localStorage.setItem(VISIT_KEY, "2026-12-20");
    Object.defineProperty(navigator, signal, { value, configurable: true });
    render(<PrivacyAnalytics />);
    act(() => void vi.advanceTimersByTime(5_000));
    expect(m.pageview).not.toHaveBeenCalled();
    Reflect.deleteProperty(navigator, signal);
  });
});

describe("hourly refresh workflow", () => {
  const workflow = fs.readFileSync(".github/workflows/refresh.yml", "utf8");

  it("calls only cron routes that exist, with the secret kept out of the command line", () => {
    const paths = [...workflow.matchAll(/\$SITE(\/api\/[a-z/-]+)/g)].map(([, path]) => path);
    expect(paths).toEqual(["/api/cron/news", "/api/cron/edition"]);
    for (const path of paths) expect(fs.existsSync(`app${path}/route.ts`), path).toBe(true);
    expect(workflow.match(/secrets\./g)).toHaveLength(1);
  });

  it("cannot be started by a pull request, and holds no repository permissions", () => {
    expect(workflow).not.toMatch(/pull_request|push:/);
    expect(workflow).toContain("permissions: {}");
  });
});
