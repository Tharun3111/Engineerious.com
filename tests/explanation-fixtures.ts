import type { StoryExplanationContent } from "@/db/schema";
import type { Edition, EditionStory } from "@/lib/explanation-queries";
import { toExplanationView, type ExplanationView } from "@/lib/explanations";
import type { CoverageView, StoryView } from "@/lib/stories";

export function makeContent(overrides: Partial<StoryExplanationContent> = {}): StoryExplanationContent {
  return {
    whatHappened: "Acme says it released an open model that controls warehouse robots.",
    whyItMatters: "Smaller firms could automate work that needed custom software.",
    engineers: "You can run the model locally and test it against your own controller.",
    leaders: "Pilot costs may fall, but safety reviews still take the same time.",
    everyone: "Robots in warehouses may get easier to teach new tasks.",
    tryThis: "Read the license before planning a pilot.",
    sourceIds: [1],
    ...overrides,
  };
}

export function makeCoverage(id: number, publisher = `Outlet ${id}`): CoverageView {
  return {
    id, publisher, title: `${publisher} headline`, url: `https://outlet${id}.dev/a`, isPrimary: false,
    publishedAt: new Date(Date.UTC(2026, 11, 24, 6, id)).toISOString(), discussion: null, timeBasis: "published",
  };
}

export function makeStory(id = 1, overrides: Partial<StoryView> = {}): StoryView {
  const coverage = overrides.coverage ?? [makeCoverage(id)];
  return {
    id, slug: `story-${id}-01234567`, title: `Story ${id}`, excerpt: `Excerpt ${id}.`, topics: [], publisherCount: coverage.length,
    firstPublishedAt: coverage[0].publishedAt, lastPublishedAt: coverage[coverage.length - 1].publishedAt, lead: coverage[0], coverage, ...overrides,
  };
}

export function makeExplanation(story: StoryView, overrides: Partial<ExplanationView> = {}): ExplanationView {
  const content = makeContent({ sourceIds: story.coverage.map((report) => report.id) });
  return { ...toExplanationView(content, "2026-12-24T10:01:00.000Z", story)!, ...overrides };
}

export function makeEntry(id: number, explained = true): EditionStory {
  const story = makeStory(id);
  return { story, explanation: explained ? makeExplanation(story) : null };
}

export function makeEdition(overrides: Partial<Edition> = {}): Edition {
  return { date: "2026-12-24", createdAt: "2026-12-24T10:02:00.000Z", stories: [makeEntry(1), makeEntry(2), makeEntry(3)], ...overrides };
}
