import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/error-message";
import { getPublishedWritingPosts } from "@/lib/content/blog";
import { getCuratedAiCorpus } from "@/lib/curated-ai-queries";
import type { PublishedDailyBrief } from "@/lib/daily-brief";
import { getIssueArchive } from "@/lib/daily-issues";
import {
  getPublishedHandbookEntries,
  type HandbookKind,
  type PublishedHandbookEntry,
} from "@/lib/handbook";
import { getModels } from "@/lib/model-queries";
import { labName } from "@/lib/models";
import { getPapers } from "@/lib/paper-queries";
import { authorLine } from "@/lib/papers";
import { getPillar } from "@/lib/pillars";
import { projects } from "@/lib/projects";
import { getRepos } from "@/lib/repo-queries";
import { repoCategoryLabel } from "@/lib/repos";
import { buildSearchIndex } from "@/lib/search-index";
import { getTopStories } from "@/lib/story-queries";
import { storyTopicLabel } from "@/lib/story-topics";
import { getActiveTopics } from "@/lib/topics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Every story /news can reach. */
const STORIES = 500;

const HANDBOOK_LABELS = {
  concept: "Handbook concept",
  framework: "Framework guide",
  model: "Model note",
} as const satisfies Record<HandbookKind, string>;

function reportSourceIssue(source: string, error: unknown): void {
  const message = errorMessage(error);
  console.error(`[search] ${source} unavailable: ${message}`);
}

async function settle<T>(
  source: string,
  load: () => T | Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await load();
  } catch (error) {
    reportSourceIssue(source, error);
    return fallback;
  }
}

function formatDailyDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00.000Z`));
}

function briefKeywords(brief: PublishedDailyBrief): string[] {
  return [
    ...brief.stories.flatMap((story) => [
      story.headline, story.category, story.sourceLabel, story.whatHappened, story.whyItMatters, story.forEngineers,
    ]),
    brief.oneThingToLearn?.title ?? "",
    brief.modelToKnow?.name ?? "",
    brief.toolOfTheDay?.name ?? "",
    brief.paperWorthKnowing?.title ?? "",
    brief.myTake,
  ];
}

/**
 * One public-only index for the command palette. Each loader owns its own
 * visibility boundary; a failed source contributes no results rather than
 * falling back to drafts, raw ingestion rows, or closed detail routes.
 */
export async function GET() {
  const [writing, dailyResult, signalResult, handbook, stories, catalogue, research, projectList] = await Promise.all([
    settle("Writing", () => getPublishedWritingPosts(), []),
    settle(
      "Daily",
      () => getIssueArchive(),
      { issues: [], error: null },
    ),
    settle(
      "AI signals",
      // Topic thresholds use the full reviewed corpus. Signal search entries
      // are capped below to the same top 100 rendered at /ai so every anchor
      // resolves to a real in-page target.
      () => getCuratedAiCorpus(),
      { signals: [], error: null },
    ),
    settle<PublishedHandbookEntry[]>("Handbook", () => getPublishedHandbookEntries(), []),
    // These four report their own failures and then return nothing.
    getTopStories({ limit: STORIES }),
    getModels(),
    getPapers(),
    getRepos(),
  ]);

  if (dailyResult.error) reportSourceIssue("Daily", dailyResult.error);
  if (signalResult.error) reportSourceIssue("AI signals", signalResult.error);

  const activeTopics = getActiveTopics(writing, signalResult.signals, handbook);
  const targetableSignals = signalResult.signals.slice(0, 100);
  const index = buildSearchIndex({
    writing: writing.map((post) => ({
      slug: post.slug,
      title: post.title,
      description: post.dek,
      label: getPillar(post.pillar)?.name ?? post.pillar,
      keywords: [post.pillar, post.format, ...post.tags, ...post.teaches],
    })),
    daily: dailyResult.issues.map((issue) => ({
      date: issue.date,
      title: issue.title,
      description: issue.description,
      label: formatDailyDate(issue.date),
      keywords: issue.kind === "automatic" ? issue.headlines : briefKeywords(issue.brief),
    })),
    signals: targetableSignals.map((signal) => ({
      itemId: signal.itemId,
      title: signal.title,
      description: signal.summary,
      label: signal.source,
      keywords: [
        signal.type,
        signal.category,
        signal.sourceSlug,
        signal.whyItMatters,
        signal.author ?? "",
        ...signal.topicSlugs,
      ],
    })),
    topics: activeTopics.map(({ topic }) => ({
      slug: topic.slug,
      title: topic.label,
      description: topic.description,
      label: "Topic hub",
      keywords: [...topic.tagAliases],
    })),
    projects: projects.map((project) => ({
      slug: project.slug,
      title: project.title,
      description: project.summary,
      label: project.status,
      keywords: [project.role, ...project.technologies, ...project.capabilities],
    })),
    stories: stories.entries.map(({ story }) => ({
      slug: story.slug,
      title: story.title,
      description: "",
      label: story.lead.publisher,
      keywords: [...story.coverage.map(({ publisher }) => publisher), ...story.topics.map((topic) => storyTopicLabel(topic) ?? "")],
    })),
    catalogue: catalogue.models.map((model) => ({
      slug: model.slug,
      title: model.name,
      description: "",
      label: labName(model.lab),
      keywords: ["AI model"],
    })),
    papers: research.papers.map((paper) => ({
      paperId: paper.id,
      title: paper.title,
      description: paper.summary?.inShort ?? "",
      label: authorLine(paper.authors),
      keywords: [paper.id, ...paper.authors],
    })),
    repos: projectList.repos.map((repo) => ({
      repoId: repo.id,
      title: repo.name,
      description: repo.description,
      label: repoCategoryLabel(repo.category),
      keywords: [repo.language ?? "", "open source"],
    })),
    handbook: handbook.map((entry) => ({
      kind: entry.kind,
      routeKind: entry.routeKind,
      slug: entry.slug,
      title: entry.title,
      description: entry.summary,
      label: HANDBOOK_LABELS[entry.kind],
      keywords: [
        ...entry.tags,
        ...entry.topicSlugs,
        ...entry.sources.flatMap((source) => [source.label, source.publisher]),
      ],
    })),
  });

  return NextResponse.json(index, {
    // A removed curated snapshot must not survive in a browser or CDN search
    // response. The public source loaders retain their own tagged server caches.
    headers: { "Cache-Control": "private, no-store" },
  });
}
