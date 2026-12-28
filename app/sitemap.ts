import type { MetadataRoute } from "next";

import { errorMessage } from "@/lib/error-message";
import { getArchiveIndex } from "@/lib/content/archive";
import { getPublishedWritingPosts } from "@/lib/content/blog";
import { getCuratedAiCorpus } from "@/lib/curated-ai-queries";
import { getIssueArchive, type IssueSummary } from "@/lib/daily-issues";
import { env } from "@/lib/env";
import {
  getPublishedHandbookEntries,
  isPublishedHandbookEntry,
  type HandbookEntry,
} from "@/lib/handbook";
import { getModels, isIndexableModel } from "@/lib/model-queries";
import { getPapers } from "@/lib/paper-queries";
import { isIndexablePaper } from "@/lib/papers";
import { projects } from "@/lib/projects";
import { isIndexableRole } from "@/lib/reader-feed";
import { getReaderFeed } from "@/lib/reader-feed-queries";
import { getRepos } from "@/lib/repo-queries";
import { ROLES } from "@/lib/roles";
import { getStorySitemap } from "@/lib/story-queries";
import {
  getActiveTopics,
  hasUsefulAiContent,
  latestAiActivityAt,
  type TopicSignal,
  type TopicWriting,
} from "@/lib/topics";

export function buildDailySitemapEntries(
  site: string,
  issues: Pick<IssueSummary, "date" | "publishedAt" | "indexable">[],
): MetadataRoute.Sitemap {
  const listed = issues.filter((issue) => issue.indexable);
  const latest = listed[0];
  if (!latest) return [];

  return [
    {
      url: `${site}/daily`,
      lastModified: latest.publishedAt,
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...listed.map((entry) => ({
      url: `${site}/daily/${entry.date}`,
      lastModified: entry.publishedAt,
      changeFrequency: "never" as const,
      priority: 0.75,
    })),
  ];
}

export function buildAiSitemapEntries(
  site: string,
  writing: readonly TopicWriting[],
  signals: readonly TopicSignal[],
  handbook: readonly HandbookEntry[] = [],
): MetadataRoute.Sitemap {
  const publicHandbook = handbook.filter(isPublishedHandbookEntry);
  if (!hasUsefulAiContent(writing, signals, publicHandbook)) return [];
  const latest = latestAiActivityAt(writing, signals, publicHandbook);
  if (!latest) return [];

  return [
    {
      url: `${site}/ai`,
      lastModified: latest,
      changeFrequency: "daily",
      priority: 0.85,
    },
    ...getActiveTopics(writing, signals, publicHandbook).flatMap((activity) =>
      activity.latestActivityAt
        ? [
            {
              url: `${site}/topics/${activity.topic.slug}`,
              lastModified: activity.latestActivityAt,
              changeFrequency: "weekly" as const,
              priority: 0.7,
            },
          ]
        : [],
    ),
    ...buildHandbookSitemapEntries(site, publicHandbook),
  ];
}

export function buildHandbookSitemapEntries(
  site: string,
  entries: readonly HandbookEntry[],
): MetadataRoute.Sitemap {
  return entries.filter(isPublishedHandbookEntry).map((entry) => ({
    url: `${site}/ai/${entry.routeKind}/${entry.slug}`,
    lastModified: entry.updatedAt,
    changeFrequency: "monthly" as const,
    priority: 0.72,
  }));
}

function loadHandbookSitemapSafely(): HandbookEntry[] {
  try {
    return getPublishedHandbookEntries();
  } catch (error) {
    const message = errorMessage(error);
    console.error(`[sitemap] Handbook unavailable: ${message}`);
    return [];
  }
}

/**
 * Static routes plus public writing, Daily, and reviewed AI pages. Item detail pages are deliberately out:
 * they are thin permalinks around an outbound link, and indexing tens of thousands of
 * them is how an aggregator earns a thin-content penalty.
 *
 * Thin pillar pages are intentionally absent. /resources is deliberately absent: it is placeholder content and is always closed. /submit is a
 * utility form, not a search landing page.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = env.siteUrl.replace(/\/$/, "");
  const [posts, archiveDays, dailyArchive, curatedResult, handbook, stories, catalogue, research, projectList, readerFeed] = await Promise.all([
    getPublishedWritingPosts(),
    getArchiveIndex(),
    getIssueArchive(),
    getCuratedAiCorpus(),
    Promise.resolve().then(loadHandbookSitemapSafely),
    getStorySitemap(),
    getModels({ keepLastGood: true }),
    getPapers({ keepLastGood: true }),
    getRepos({ keepLastGood: true }),
    getReaderFeed({ keepLastGood: true }),
  ]);
  const dailyEntries = buildDailySitemapEntries(site, dailyArchive.issues);
  const aiEntries = buildAiSitemapEntries(site, posts, curatedResult.signals, handbook);

  return [
    { url: `${site}/`, changeFrequency: "weekly", priority: 1 },
    ...(posts[0]
      ? [
          { url: `${site}/blog`, lastModified: posts[0].date, changeFrequency: "weekly" as const, priority: 0.9 },
          { url: `${site}/archive`, lastModified: posts[0].date, changeFrequency: "daily" as const, priority: 0.6 },
        ]
      : []),
    // Per-day pages are self-canonical (they show a summary + link, not the full post
    // body, so it's genuinely distinct content, not a duplicate of /blog/[slug]) — low
    // priority since it's a browse-by-date view, not competing with the primary permalink.
    ...archiveDays.map((day) => ({
      url: `${site}/archive/${day.date}`,
      ...(day.posts[0] ? {
        lastModified: new Date(Math.max(...day.posts.map((post) => post.date.getTime()))),
      } : {}),
      changeFrequency: "yearly" as const,
      priority: 0.3,
    })),
    ...posts.map((post) => ({
        url: `${site}/blog/${post.slug}`,
        lastModified: post.date,
        changeFrequency: "monthly" as const,
        priority: 0.8,
      })),
    // Listed once real stories exist; each permalink here has several publishers.
    ...(stories[0]
      ? [{ url: `${site}/news`, lastModified: new Date(stories[0].lastPublishedAt), changeFrequency: "hourly" as const, priority: 0.9 }]
      : []),
    ...stories.map((story) => ({
      url: `${site}/news/${story.slug}`,
      lastModified: new Date(story.lastPublishedAt),
      changeFrequency: "daily" as const,
      priority: 0.6,
    })),
    ...(stories[0] ? [{ url: `${site}/calendar`, changeFrequency: "daily" as const, priority: 0.9 }] : []),
    ...ROLES.filter(({ slug }) => isIndexableRole(readerFeed.feed, slug)).map(({ slug }) => ({
      url: `${site}/for/${slug}`,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...(catalogue.models[0] ? [{ url: `${site}/models`, changeFrequency: "daily" as const, priority: 0.9 }] : []),
    ...(catalogue.models.some(({ priceInput }) => priceInput !== null) ? [{ url: `${site}/models/cost`, changeFrequency: "weekly" as const, priority: 0.8 }] : []),
    ...catalogue.models.filter(isIndexableModel).map((model) => ({
      url: `${site}/models/${model.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...(research.papers[0] ? [{ url: `${site}/papers`, changeFrequency: "daily" as const, priority: 0.8 }] : []),
    ...research.papers.filter(isIndexablePaper).map((paper) => ({
      url: `${site}/papers/${paper.id}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...(projectList.repos[0] ? [{ url: `${site}/open-source`, changeFrequency: "daily" as const, priority: 0.8 }] : []),
    ...dailyEntries,
    ...aiEntries,
    { url: `${site}/projects`, changeFrequency: "monthly" as const, priority: 0.8 },
    ...projects.map((project) => ({
      url: `${site}/projects/${project.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.75,
    })),
    { url: `${site}/about`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${site}/subscribe`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${site}/privacy`, changeFrequency: "yearly" as const, priority: 0.4 },
    { url: `${site}/editorial-standards`, changeFrequency: "yearly" as const, priority: 0.4 },
    { url: `${site}/corrections`, changeFrequency: "yearly" as const, priority: 0.4 },
    { url: `${site}/ethics`, changeFrequency: "yearly" as const, priority: 0.4 },
  ];
}
