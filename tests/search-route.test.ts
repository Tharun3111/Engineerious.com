import { beforeEach, describe, expect, it, vi } from "vitest";

import { parsePublishedDailyBrief } from "@/lib/daily-brief";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { makeStory } from "@/tests/explanation-fixtures";
import { makePaper, makeRepo, makeSummary } from "@/tests/listing-fixtures";
import { makeModel } from "@/tests/model-fixtures";

const mocks = vi.hoisted(() => ({
  getPublishedWritingPosts: vi.fn(),
  getDailyBriefArchive: vi.fn(),
  getEditionList: vi.fn(async (): Promise<unknown> => ({ editions: [], error: null })),
  getCuratedAiCorpus: vi.fn(),
  getPublishedHandbookEntries: vi.fn(),
  stories: vi.fn(async (): Promise<unknown> => ({ entries: [], error: null })),
  models: vi.fn(async (): Promise<unknown> => ({ models: [], error: null })),
  papers: vi.fn(async (): Promise<unknown> => ({ papers: [], error: null })),
  repos: vi.fn(async (): Promise<unknown> => ({ repos: [], checkedAt: null, error: null })),
}));

vi.mock("@/lib/story-queries", () => ({ getTopStories: mocks.stories, STORY_CACHE_TAG: "stories" }));
vi.mock("@/lib/model-queries", () => ({ getModels: mocks.models }));
vi.mock("@/lib/paper-queries", () => ({ getPapers: mocks.papers }));
vi.mock("@/lib/repo-queries", () => ({ getRepos: mocks.repos }));
vi.mock("@/lib/content/blog", () => ({
  getPublishedWritingPosts: mocks.getPublishedWritingPosts,
}));
vi.mock("@/lib/explanation-queries", () => ({ getEditionList: mocks.getEditionList }));
vi.mock("@/lib/daily-queries", () => ({
  getDailyBriefArchive: mocks.getDailyBriefArchive,
}));
vi.mock("@/lib/curated-ai-queries", () => ({
  getCuratedAiCorpus: mocks.getCuratedAiCorpus,
}));
vi.mock("@/lib/handbook", () => ({
  getPublishedHandbookEntries: mocks.getPublishedHandbookEntries,
}));

import { GET } from "@/app/api/search/route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getPublishedWritingPosts.mockResolvedValue([
    {
      slug: "production-rag",
      title: "Production RAG",
      dek: "A reviewed retrieval field note.",
      pillar: "rag-mlops",
      format: "field_note",
      tags: ["RAG"],
      teaches: ["retrieval evaluation"],
      draft: false,
      authenticityStatus: "verified",
      origin: "human",
      date: new Date("2026-08-24T12:00:00.000Z"),
    },
  ]);
  const brief = parsePublishedDailyBrief(makeDailyBrief());
  mocks.getDailyBriefArchive.mockResolvedValue({
    briefs: [
      {
        digestId: 7,
        date: brief.date,
        publishedAt: new Date("2026-08-25T12:00:00.000Z"),
        brief,
      },
    ],
    error: null,
  });
  mocks.getCuratedAiCorpus.mockResolvedValue({
    signals: [
      {
        schemaVersion: 1,
        itemId: 42,
        type: "news",
        title: "A reviewed agent release",
        url: "https://example.com/agents",
        summary: "A public immutable summary.",
        category: "agents",
        topicSlugs: ["agents"],
        whyItMatters: "The tool boundary changed.",
        source: "Example Lab",
        sourceSlug: "example-lab",
        sourceWeight: 1,
        author: null,
        sourcePublishedAt: "2026-08-25T08:00:00.000Z",
        firstSeen: "2026-08-25T08:05:00.000Z",
        curatedAt: "2026-08-25T10:00:00.000Z",
        curatedBy: "Tharun",
        rankScore: 12,
      },
    ],
    error: null,
  });
  mocks.getPublishedHandbookEntries.mockReturnValue([
    {
      kind: "concept",
      routeKind: "concepts",
      slug: "hybrid-search",
      title: "Hybrid search",
      summary: "A reviewed retrieval reference.",
      tags: ["retrieval"],
      topicSlugs: [],
      sources: [
        {
          label: "Primary docs",
          publisher: "Example Lab",
          url: "https://example.com/docs",
        },
      ],
      draft: false,
      authenticityStatus: "verified",
      origin: "human",
      publishedAt: new Date("2026-08-20T10:00:00.000Z"),
      updatedAt: new Date("2026-08-24T10:00:00.000Z"),
      reviewedBy: "Tharun",
      reviewedAt: new Date("2026-08-24T11:00:00.000Z"),
      myTake: "Use it when either lexical or semantic retrieval alone leaves measurable gaps.",
    },
  ]);
});

describe("GET /api/search", () => {
  it("covers news, models, papers and projects", async () => {
    const story = makeStory(1, { topics: ["agents", "retired-topic"] });
    mocks.stories.mockResolvedValueOnce({ entries: [{ story, rankWeight: 3 }], error: null });
    mocks.models.mockResolvedValueOnce({ models: [makeModel("gpt-9", { name: "GPT 9" })], error: null });
    mocks.papers.mockResolvedValueOnce({ papers: [makePaper("2612.00001", { summary: makeSummary() }), makePaper("2612.00002")], error: null });
    mocks.repos.mockResolvedValueOnce({ repos: [makeRepo(7, { language: null }), makeRepo(8)], checkedAt: null, error: null });
    const index = (await (await GET()).json()) as { id: string; label: string; description: string; keywords: string[] }[];
    const found = (id: string) => index.find((entry) => entry.id === id)!;
    expect(index[0]).toMatchObject({ id: `story:${story.slug}`, label: "Outlet 1", keywords: ["Outlet 1", "Agents"] });
    expect(found("catalogue:gpt-9")).toMatchObject({ title: "GPT 9", label: "OpenAI" });
    expect(found("paper:2612.00001")).toMatchObject({ description: makeSummary().inShort, label: "Ada One, Ben Two" });
    expect(found("paper:2612.00002").description).toBe("");
    expect(found("repo:7")).toMatchObject({ label: "Build agents", keywords: ["open source"] });
    expect(found("repo:8").keywords).toContain("Python");
    expect(mocks.stories).toHaveBeenCalledWith({ limit: 500 });
  });

  it("finds an automatic edition by its headlines", async () => {
    mocks.getEditionList.mockResolvedValueOnce({
      editions: [{ date: "2026-12-24", createdAt: "2026-12-24T10:00:00.000Z", storyCount: 4, explainedCount: 4, headlines: ["Quokka 7 is out"] }], error: null,
    });
    const index = await (await GET()).json();
    expect(index).toContainEqual(expect.objectContaining({ href: "/daily/2026-12-24", title: "AI news for December 24, 2026", keywords: ["Quokka 7 is out"] }));
  });

  it("orchestrates only public loaders and returns the normalized cross-content index", async () => {
    const response = await GET();
    const index = await response.json();

    expect(mocks.getPublishedWritingPosts).toHaveBeenCalledOnce();
    expect(mocks.getDailyBriefArchive).toHaveBeenCalledWith(100);
    expect(mocks.getCuratedAiCorpus).toHaveBeenCalledOnce();
    expect(index.map((entry: { kind: string }) => entry.kind)).toEqual([
      "writing",
      "daily",
      "signal",
      "topic",
      "project",
      "concept",
    ]);
    expect(index).toContainEqual(
      expect.objectContaining({
        id: "signal:42",
        href: "/ai?signal=42#signal-42",
      }),
    );
    expect(index).toContainEqual(
      expect.objectContaining({ id: "topic:rag", href: "/topics/rag" }),
    );
    expect(index).toContainEqual(
      expect.objectContaining({
        id: "concept:hybrid-search",
        href: "/ai/concepts/hybrid-search",
      }),
    );
    expect(index).not.toContainEqual(
      expect.objectContaining({ href: "/models/hybrid-search" }),
    );
    expect(index).not.toContainEqual(expect.objectContaining({ id: "topic:agents" }));
    expect(Object.keys(index.find((entry: { id: string }) => entry.id === "signal:42")).sort()).toEqual(
      ["id", "kind", "href", "title", "description", "label", "keywords"].sort(),
    );
    expect(response.headers.get("Cache-Control")).toBe(
      "private, no-store",
    );
  });

  it("fails a broken source closed without replacing it with private data", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.getPublishedWritingPosts.mockRejectedValue(new Error("writing unavailable"));
    mocks.getDailyBriefArchive.mockRejectedValue(new Error("daily unavailable"));
    mocks.getCuratedAiCorpus.mockRejectedValue(new Error("signals unavailable"));
    mocks.getPublishedHandbookEntries.mockImplementation(() => {
      throw new Error("handbook unavailable");
    });

    const response = await GET();
    const index = await response.json();

    expect(index.every((entry: { kind: string }) => entry.kind === "project")).toBe(true);
    expect(index.some((entry: { href: string }) => entry.href.startsWith("/blog/"))).toBe(false);
    expect(index.some((entry: { href: string }) => entry.href.startsWith("/daily/"))).toBe(false);
    expect(index.some((entry: { href: string }) => entry.href.includes("#signal-"))).toBe(false);
    expect(errorSpy).toHaveBeenCalledTimes(4);
    errorSpy.mockRestore();
  });

  it("copes with sparse entries, and logs a source that is only partly readable", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const [writing] = await mocks.getPublishedWritingPosts();
    mocks.getPublishedWritingPosts.mockResolvedValue([{ ...writing, pillar: "retired" }]);
    const { signals } = await mocks.getCuratedAiCorpus();
    mocks.getCuratedAiCorpus.mockResolvedValue({ signals: [{ ...signals[0], author: "Ada" }], error: "one bad signal" });
    const brief = parsePublishedDailyBrief(makeDailyBrief({
      oneThingToLearn: null, modelToKnow: null, paperWorthKnowing: null,
      toolOfTheDay: { name: "Tool", whatItIs: "A tool.", whenToUse: "Often.", sourceUrls: ["https://example.com/tool"] },
    }));
    mocks.getDailyBriefArchive.mockResolvedValue({ briefs: [{ digestId: 1, date: brief.date, publishedAt: new Date(), brief }], error: "one bad brief" });
    mocks.getPublishedHandbookEntries.mockImplementation(() => { throw "odd"; });

    const index = await (await GET()).json();
    expect(index).toContainEqual(expect.objectContaining({ kind: "writing", label: "retired" }));
    expect(index.find((entry: { kind: string }) => entry.kind === "daily").keywords).toContain("Tool");
    expect(index.find((entry: { kind: string }) => entry.kind === "signal").keywords).toContain("Ada");
    expect(log.mock.calls.flat()).toEqual([
      "[search] Handbook unavailable: odd", "[search] Daily unavailable: one bad brief", "[search] AI signals unavailable: one bad signal",
    ]);
    log.mockRestore();
  });

  it("uses the full corpus for topics but indexes only /ai-targetable top-100 signals", async () => {
    mocks.getPublishedWritingPosts.mockResolvedValue([]);
    const makeSignal = (itemId: number, topicSlugs: string[], rankScore: number) => ({
      schemaVersion: 1 as const,
      itemId,
      type: "news" as const,
      title: `Signal ${itemId}`,
      url: `https://example.com/${itemId}`,
      summary: "Reviewed summary.",
      category: "agents" as const,
      topicSlugs,
      whyItMatters: "Reviewed consequence.",
      source: "Example Lab",
      sourceSlug: "example-lab",
      sourceWeight: 1,
      author: null,
      sourcePublishedAt: null,
      firstSeen: "2026-08-25T08:00:00.000Z",
      curatedAt: new Date(Date.UTC(2026, 7, 25, 10, itemId)).toISOString(),
      curatedBy: "Tharun",
      rankScore,
    });
    const higherUnrelated = Array.from({ length: 100 }, (_, index) =>
      makeSignal(index + 1, [], 200 - index),
    );
    const lowRankedTopic = [
      makeSignal(101, ["agents"], 0.03),
      makeSignal(102, ["agents"], 0.02),
      makeSignal(103, ["agents"], 0.01),
    ];
    mocks.getCuratedAiCorpus.mockResolvedValue({
      signals: [...higherUnrelated, ...lowRankedTopic],
      error: null,
    });

    const response = await GET();
    const index = await response.json();
    const signalResults = index.filter((entry: { kind: string }) => entry.kind === "signal");

    expect(index).toContainEqual(
      expect.objectContaining({ id: "topic:agents", href: "/topics/agents" }),
    );
    expect(signalResults).toHaveLength(100);
    expect(signalResults).toContainEqual(
      expect.objectContaining({
        id: "signal:100",
        href: "/ai?signal=100#signal-100",
      }),
    );
    expect(signalResults).not.toContainEqual(expect.objectContaining({ id: "signal:101" }));
  });
});
