import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ posts: vi.fn(), corpus: vi.fn(), handbook: vi.fn(), start: [] as string[], undated: false }));
vi.mock("@/lib/content/blog", () => ({ getPublishedWritingPosts: m.posts }));
vi.mock("@/lib/curated-ai-queries", () => ({ getCuratedAiCorpus: m.corpus }));
vi.mock("@/lib/handbook", async (original) => ({ ...(await original<typeof import("@/lib/handbook")>()), getPublishedHandbookEntries: m.handbook }));
vi.mock("@/lib/topics", async (original) => {
  const actual = await original<typeof import("@/lib/topics")>();
  return {
    ...actual,
    getTopic: (slug: string) => {
      const topic = actual.getTopic(slug);
      return topic && { ...topic, startHereSlugs: m.start };
    },
    buildTopicActivity: (...args: Parameters<typeof actual.buildTopicActivity>) => {
      const activity = actual.buildTopicActivity(...args);
      return m.undated ? { ...activity, latestActivityAt: null } : activity;
    },
  };
});

import TopicPage, { generateMetadata, topicBreadcrumbJsonLd } from "@/app/topics/[slug]/page";
import { topics } from "@/lib/topics";

const params = Promise.resolve({ slug: "rag" });
const html = async () => renderToStaticMarkup(await TopicPage({ params }));
const post = (slug: string) => ({
  slug, title: `Post ${slug}`, dek: "Dek.", tags: ["rag"], draft: false, authenticityStatus: "verified", origin: "human",
  date: new Date("2026-08-20T12:00:00Z"), readingMinutes: 3,
});
const entry = {
  kind: "concept", routeKind: "concepts", slug: "hybrid-search", title: "Hybrid search", summary: "S.", body: "B.", myTake: "T.", sources: [{ label: "Docs", url: "https://example.com" }], tags: [], topicSlugs: ["rag"],
  draft: false, authenticityStatus: "verified", origin: "human", reviewedBy: "R", readingMinutes: 4,
  publishedAt: new Date("2026-08-20T10:00:00Z"), updatedAt: new Date("2026-08-24T10:00:00Z"), reviewedAt: new Date("2026-08-24T11:00:00Z"),
};

beforeEach(() => {
  m.start = [];
  m.undated = false;
  m.posts.mockResolvedValue([post("a"), post("b")]);
  m.corpus.mockResolvedValue({ signals: [], error: null });
  m.handbook.mockReturnValue([]);
});

describe("topic page", () => {
  it("lists writing, and carries a share image", async () => {
    const page = await html();
    expect(page).toContain("Verified Writing");
    expect(page).toContain("2026-08-20");
    expect(page).not.toContain("Start here");
    expect(page).not.toContain("What changed");
    expect(await generateMetadata({ params })).toMatchObject({ openGraph: { images: "/opengraph-image" } });
    expect(topicBreadcrumbJsonLd(topics[0]).itemListElement).toHaveLength(3);
  });

  it("shows a recommended post once, first, and skips one that is not published", async () => {
    m.start = ["b", "unpublished"];
    m.handbook.mockReturnValue([entry]);
    const page = await html();
    expect(page.indexOf("Start here")).toBeLessThan(page.indexOf("Hybrid search"));
    expect(page.indexOf("Hybrid search")).toBeLessThan(page.indexOf("Post a"));
    expect(page.match(/href="\/blog\/b"/g)).toHaveLength(1);
    expect(page).not.toContain("unpublished");
  });

  it("keeps the rest of the page when signals or the handbook fail", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.corpus.mockResolvedValue({ signals: [], error: "down" });
    for (const cause of [new Error("bad file"), "bad file"]) {
      m.handbook.mockImplementationOnce(() => { throw cause; });
      const page = await html();
      expect(page).toContain("Post a");
      expect(page).toContain("What changed");
      expect(log).toHaveBeenLastCalledWith("[topic-page] Handbook unavailable: bad file");
    }
    log.mockRestore();
  });

  it("omits the activity date when there is none", async () => {
    expect(await html()).toContain("Latest activity");
    m.undated = true;
    expect(await html()).not.toContain("Latest activity");
  });
});
