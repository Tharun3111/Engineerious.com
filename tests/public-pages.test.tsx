import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BlogPost } from "@/lib/content/blog";
import { parsePublishedDailyBrief } from "@/lib/daily-brief";
import type { PublicDailyBrief } from "@/lib/daily-queries";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { makeEdition, makeEntry } from "@/tests/explanation-fixtures";

const m = vi.hoisted(() => ({
  posts: [] as unknown[],
  post: null as unknown,
  adjacent: { newer: null as unknown, older: null as unknown },
  latest: { brief: null as unknown, error: null as string | null },
  byDate: { brief: null as unknown, error: null as string | null },
  archive: { briefs: [] as unknown[], error: null as string | null },
  editions: [] as unknown[],
  edition: null as unknown,
  editionError: null as string | null,
  signals: { signals: [] as unknown[], error: null as string | null },
}));
class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound("NEXT_NOT_FOUND");
  },
  useRouter: () => ({}),
}));
vi.mock("next-mdx-remote/rsc", () => ({
  MDXRemote: ({ source, components }: { source: string; components: { h2: (p: { children?: ReactNode }) => ReactNode } }) => (
    <>
      <components.h2>What broke</components.h2>
      <components.h2>!!!</components.h2>
      <p>{source}</p>
    </>
  ),
}));
vi.mock("@/lib/content/blog", async (original) => ({
  ...(await original<typeof import("@/lib/content/blog")>()),
  getPublishedWritingPosts: async () => m.posts,
  getAllPosts: async () => m.posts,
  getPost: async () => m.post,
  getAdjacentPosts: async () => m.adjacent,
  isVisible: (entry: { draft: boolean }) => !entry.draft,
}));
vi.mock("@/lib/content/sync", async (original) => ({
  ...(await original<typeof import("@/lib/content/sync")>()),
  getPostDistribution: async () => ({ x: "https://x.com/a/status/1", mastodon: "https://m.example/1" }),
}));
vi.mock("@/lib/stocks", async (original) => ({
  ...(await original<typeof import("@/lib/stocks")>()),
  getStockStripQuotes: async () => [],
}));
vi.mock("@/lib/daily-queries", async (original) => ({
  ...(await original<typeof import("@/lib/daily-queries")>()),
  getLatestDailyBrief: async () => m.latest,
  getDailyBriefByDate: async () => m.byDate,
  getDailyBriefArchive: async () => m.archive,
}));
vi.mock("@/lib/explanation-queries", () => ({
  getEditionList: async () => ({ editions: m.editions, error: m.editionError }),
  getEdition: async () => ({ edition: m.edition, error: m.editionError }),
}));
vi.mock("@/lib/curated-ai-queries", async (original) => ({
  ...(await original<typeof import("@/lib/curated-ai-queries")>()),
  getCuratedAiSignals: async () => m.signals,
}));

import BlogPage from "@/app/blog/page";
import BlogPostPage, * as blogPost from "@/app/blog/[slug]/page";
import BlogOg, { generateStaticParams as blogOgParams } from "@/app/blog/[slug]/opengraph-image";
import DailyPage, { generateMetadata as dailyMetadata } from "@/app/daily/page";
import DailyDatePage, { generateMetadata as dateMetadata } from "@/app/daily/[date]/page";
import DailyOg from "@/app/daily/[date]/opengraph-image";
import SiteOg, { alt } from "@/app/opengraph-image";
import HomePage from "@/app/page";
import ProjectPage, * as project from "@/app/projects/[slug]/page";
import { GET as rss } from "@/app/rss.xml/route";
import { AUTHOR_NAME, SITE_TAGLINE } from "@/lib/site";

const AUTHOR_WORDS = /tharun|chowdary|malepati/i;
const slug = (value: string) => ({ params: Promise.resolve({ slug: value }) });
const day = (value: string) => ({ params: Promise.resolve({ date: value }) });

function post(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    slug: "a-post",
    title: "A post",
    dek: "What it says",
    date: new Date("2026-08-20T00:00:00.000Z"),
    pillar: "mcp",
    tags: ["auth"],
    format: "article",
    origin: "human",
    sourceStatus: "primary",
    testedStatus: "not_tested",
    authenticityStatus: "verified",
    reviewedBy: "Reviewer",
    reviewedAt: new Date("2026-08-20T00:00:00.000Z"),
    teaches: ["one"],
    notCovered: ["two"],
    draft: false,
    featured: false,
    body: "Body text",
    readingMinutes: 3,
    source: "mdx",
    ...overrides,
  } as BlogPost;
}

function brief(date = "2026-08-25"): PublicDailyBrief {
  return {
    digestId: 1,
    date,
    reviewed: true,
    publishedAt: new Date(`${date}T16:00:00.000Z`),
    brief: parsePublishedDailyBrief(makeDailyBrief({ date })),
  };
}

async function expectPng(response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
}

beforeEach(() => {
  m.posts = [];
  m.post = null;
  m.adjacent = { newer: null, older: null };
  m.latest = { brief: null, error: null };
  m.byDate = { brief: null, error: null };
  m.archive = { briefs: [], error: null };
  m.editions = [];
  m.edition = null;
  m.editionError = null;
  m.signals = { signals: [], error: null };
});

describe("home", () => {
  it("leads with the brand, and leaves out writing until there is some", async () => {
    const html = renderToStaticMarkup(await HomePage());
    expect(html).toContain(SITE_TAGLINE);
    expect(html).not.toContain("Latest writing");
    expect(html).not.toMatch(AUTHOR_WORDS);
  });

  it("leads with an editorial pick, then lists the rest once", async () => {
    m.posts = [
      post({ slug: "new", title: "Newest", pillar: "unknown" as never }),
      post({ slug: "pick", title: "Picked", featured: true }),
      post({ slug: "pick-2", title: "Picked too", featured: true, date: new Date("2026-01-01") }),
    ];
    const html = renderToStaticMarkup(await HomePage());
    expect(html).toContain("Start here");
    expect(html.match(/href="\/blog\/pick"/g)).toHaveLength(1);
  });

  it("counts a single source without a plural", async () => {
    const one = makeDailyBrief();
    m.latest = {
      brief: {
        ...brief(),
        brief: parsePublishedDailyBrief({
          ...one, stories: [one.stories[0]], oneThingToLearn: null, modelToKnow: null, paperWorthKnowing: null,
        }),
      },
      error: null,
    };
    expect(renderToStaticMarkup(await HomePage())).toMatch(/1 source</);
  });

  it("falls back to the newest post when there is no pick or known pillar", async () => {
    m.posts = [post({ title: "Only", pillar: "unknown" as never })];
    const html = renderToStaticMarkup(await HomePage());
    expect(html).toContain("Latest writing");
    expect(html).not.toContain("pill-accent");
  });
});

describe("blog", () => {
  it("renders the archive, empty or not", async () => {
    expect(renderToStaticMarkup(await BlogPage())).toContain("No entries are published yet.");
    m.posts = [post()];
    expect(renderToStaticMarkup(await BlogPage())).toContain("A post");
  });

  it("signs a human post and links its neighbours", async () => {
    m.post = post();
    m.adjacent = { newer: post({ slug: "newer", title: "Newer" }), older: post({ slug: "older", title: "Older" }) };
    const html = renderToStaticMarkup(await BlogPostPage(slug("a-post")));
    expect(html).toContain(AUTHOR_NAME);
    expect(html).toContain('id="what-broke"');
    expect(html).toContain('href="/blog/newer"');
    expect(html).toContain('href="/blog/older"');
    expect(html).toContain("mastodon");
    expect(html).toContain('"@type":"Person"');
  });

  it("never signs a machine draft with a person's name", async () => {
    m.post = post({ origin: "ai_generated", reviewedAt: undefined, tags: [], pillar: undefined as never, canonical: "https://elsewhere.dev/p" });
    const html = renderToStaticMarkup(await BlogPostPage(slug("a-post")));
    expect(html).not.toContain(AUTHOR_NAME);
    expect(html).toContain("AI draft");
    expect(html).toContain("https://elsewhere.dev/p");
    const metadata = await blogPost.generateMetadata(slug("a-post"));
    expect(metadata.authors).toEqual([{ name: "Engineerious" }]);
    expect(metadata.alternates?.canonical).toBe("https://elsewhere.dev/p");
  });

  it("labels AI-assisted work and handles an unknown pillar", async () => {
    m.post = post({ origin: "ai_assisted", pillar: "gone" as never });
    expect(renderToStaticMarkup(await BlogPostPage(slug("a-post")))).toContain("AI-assisted");
    expect((await blogPost.generateMetadata(slug("a-post"))).alternates?.canonical).toMatch(/\/blog\/a-post$/);
  });

  it("404s for missing and draft posts, in the page, metadata and share image", async () => {
    for (const value of [null, post({ draft: true })]) {
      m.post = value;
      await expect(BlogPostPage(slug("x"))).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(BlogOg(slug("x"))).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await blogPost.generateMetadata(slug("x"))).toEqual({});
    }
  });

  it("hides the distribution block with no safe links and lists static params", async () => {
    expect(renderToStaticMarkup(<blogPost.DistributionLinks distribution={{ x: "javascript:alert(1)" }} />)).toBe("");
    m.posts = [post()];
    expect(await blogPost.generateStaticParams()).toEqual([{ slug: "a-post" }]);
    expect(await blogOgParams()).toEqual([{ slug: "a-post" }]);
  });

  it("draws real share images for short and long titles", async () => {
    m.post = post();
    await expectPng(await BlogOg(slug("a-post")));
    m.post = post({ title: "A very long title ".repeat(6), dek: "", origin: "ai_generated" });
    await expectPng(await BlogOg(slug("a-post")));
    expect(alt).not.toMatch(AUTHOR_WORDS);
    await expectPng(SiteOg());
  });
});

describe("daily", () => {
  it("separates empty from unavailable", async () => {
    expect(renderToStaticMarkup(await DailyPage())).toContain('data-feed-state="empty"');
    expect((await dailyMetadata()).robots).toMatchObject({ index: false });
    m.latest = { brief: null, error: "down" };
    expect(renderToStaticMarkup(await DailyPage())).toContain('data-feed-state="unavailable"');
    m.latest = { brief: null, error: null };
    m.archive = { briefs: [], error: "down" };
    expect(renderToStaticMarkup(await DailyPage())).toContain('data-feed-state="unavailable"');
  });

  it("shows the latest issue and only earlier ones in the archive", async () => {
    m.latest = { brief: brief(), error: null };
    m.archive = { briefs: [brief(), brief("2026-08-24")], error: null };
    const html = renderToStaticMarkup(await DailyPage());
    expect(html).toContain("Aug 24, 2026");
    expect(html).not.toContain("Aug 25, 2026");
    expect(html).toContain("Editor’s take");
    expect(html).not.toMatch(AUTHOR_WORDS);
    expect((await dailyMetadata()).openGraph).toMatchObject({ url: "/daily" });
    m.archive = { briefs: [brief()], error: null };
    expect(renderToStaticMarkup(await DailyPage())).not.toContain("Earlier editions");
  });

  it("renders every optional module, and none when absent", async () => {
    const full = brief();
    full.brief = parsePublishedDailyBrief(
      makeDailyBrief({
        toolOfTheDay: { name: "Tool", whatItIs: "A tool.", whenToUse: "Often.", sourceUrls: ["https://example.com/tool"] },
      }),
    );
    m.byDate = { brief: full, error: null };
    const html = renderToStaticMarkup(await DailyDatePage(day("2026-08-25")));
    for (const label of ["One thing to learn", "Model to know", "Tool of the day", "Paper worth knowing"]) {
      expect(html).toContain(label);
    }
    const bare = brief();
    bare.brief = parsePublishedDailyBrief(
      makeDailyBrief({ oneThingToLearn: null, modelToKnow: null, toolOfTheDay: null, paperWorthKnowing: null }),
    );
    m.byDate = { brief: bare, error: null };
    expect(renderToStaticMarkup(await DailyDatePage(day("2026-08-25")))).not.toContain("Learning notes and spotlights");
    expect((await dateMetadata(day("2026-08-25"))).authors).toEqual([{ name: "Engineerious" }]);
    await expectPng(await DailyOg(day("2026-08-25")));
    bare.brief = { ...bare.brief, title: "Long title ".repeat(12).trim() };
    await expectPng(await DailyOg(day("2026-08-25")));
  });

  const summary = (date: string, explainedCount = 3) => ({
    date, createdAt: `${date}T10:00:00.000Z`, storyCount: 3, explainedCount, headlines: [`Top ${date}`, "Second", "Third"],
  });

  it("shows the newest automatic edition, with reviewed days marked in the archive", async () => {
    m.latest = { brief: brief("2026-12-22"), error: null };
    m.archive = { briefs: [brief("2026-12-22")], error: null };
    m.editions = [summary("2026-12-24"), summary("2026-12-23"), summary("2026-12-22")];
    m.edition = makeEdition();
    const html = renderToStaticMarkup(await DailyPage());
    expect(html).toContain("AI news for December 24, 2026");
    expect(html).toContain("Top 2026-12-23");
    expect(html).not.toContain("Top 2026-12-22");
    expect(html).toContain("Reviewed by an editor");
    expect(await dailyMetadata()).toMatchObject({ robots: { index: true }, openGraph: { title: "AI news for December 24, 2026" }, description: "Story 1; Story 2; Story 3" });
  });

  it("keeps thin automatic editions out of search", async () => {
    m.editions = [summary("2026-12-24", 1)];
    m.edition = makeEdition({ stories: [makeEntry(1), makeEntry(2, false), makeEntry(3, false)] });
    expect((await dailyMetadata()).robots).toEqual({ index: false, follow: true });
    expect((await dateMetadata(day("2026-12-24"))).robots).toEqual({ index: false, follow: true });
  });

  it("gives an automatic edition its own page, list data and share image", async () => {
    m.edition = makeEdition();
    const html = renderToStaticMarkup(await DailyDatePage(day("2026-12-24")));
    expect(html).toContain('"@type":"CollectionPage"');
    expect(html).toContain('"url":"https://engineerious.com/news/story-2-01234567"');
    expect(html).not.toContain('"@type":"Article"');
    expect(html).not.toMatch(/Human approved|Reviewed Daily Brief/);
    expect(await dateMetadata(day("2026-12-24"))).toMatchObject({ robots: { index: true }, alternates: { canonical: "/daily/2026-12-24" } });
    await expectPng(await DailyOg(day("2026-12-24")));
  });

  it("says that AI wrote a brief nobody read, everywhere it appears", async () => {
    const written = { ...brief(), reviewed: false, brief: makeDailyBrief({ myTake: "" }) };
    m.byDate = { brief: written, error: null };
    const html = renderToStaticMarkup(await DailyDatePage(day("2026-08-25")));
    expect(html).toContain("AI-generated");
    expect(html).toContain("No person checked it first.");
    expect(html).toContain('"@type":"CollectionPage"');
    expect(html).toContain('"url":"https://engineerious.com/daily/2026-08-25#story-business"');
    expect(html).not.toMatch(/Human approved|Reviewed Daily Brief|reviewed stories|Editor’s take|"@type":"Article"/);
    await expectPng(await DailyOg(day("2026-08-25")));
    m.latest = m.byDate;
    m.archive = { briefs: [written, { ...written, date: "2026-08-24" }], error: null };
    const list = renderToStaticMarkup(await DailyPage());
    expect(list).toContain("Aug 24, 2026");
    expect(list).not.toContain("Reviewed by an editor");
    const feed = await (await rss()).text();
    expect(feed).toContain("<description>Written by AI, not checked by a person. ");
    expect(feed).not.toContain("take:");
  });

  it("404s bad and missing dates, and fails loudly when the database is down", async () => {
    for (const load of [DailyDatePage, dateMetadata, DailyOg]) {
      await expect(load(day("nope"))).rejects.toThrow("NEXT_NOT_FOUND");
      m.byDate = { brief: null, error: null };
      await expect(load(day("2026-08-25"))).rejects.toThrow("NEXT_NOT_FOUND");
      m.byDate = { brief: null, error: "down" };
      await expect(load(day("2026-08-25"))).rejects.toThrow(/safely/);
    }
  });
});

describe("projects and feed", () => {
  it("renders a project under the publication and 404s unknown ones", async () => {
    expect(project.generateStaticParams()).toEqual([{ slug: "engineerious" }]);
    const html = renderToStaticMarkup(await ProjectPage(slug("engineerious")));
    expect(html).not.toMatch(AUTHOR_WORDS);
    expect((await project.generateMetadata(slug("engineerious"))).title).toContain("Engineerious");
    expect((await project.generateMetadata(slug("nope"))).robots).toMatchObject({ index: false });
    await expect(ProjectPage(slug("nope"))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("says so when a feed entry is an automatic edition", async () => {
    m.editions = [{ date: "2026-12-24", createdAt: "2026-12-24T10:00:00.000Z", storyCount: 3, explainedCount: 3, headlines: ["A & B", "C"] }];
    expect(await (await rss()).text()).toContain("<description>Automatic edition. Top stories: A &amp; B; C</description>");
  });

  it("serves writing and daily issues in one brand-only feed", async () => {
    m.posts = [post()];
    m.archive = { briefs: [brief()], error: null };
    const response = await rss();
    const xml = await response.text();
    expect(response.headers.get("content-type")).toContain("application/rss+xml");
    expect(xml).toContain("Editor&apos;s take:");
    expect(xml).toContain("/blog/a-post");
    expect(xml).not.toMatch(AUTHOR_WORDS);
  });
});
