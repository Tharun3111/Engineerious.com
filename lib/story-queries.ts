import { and, desc, eq, gte, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { items, stories, storyExplanations } from "@/db/schema";
import { errorMessage } from "@/lib/error-message";
import { DATA_CACHE_SECONDS } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { GRAVITY, POINTS_OFFSET, STORY_AGE_OFFSET_HOURS, storyScore } from "@/lib/ranking";
import { storyItemSelection } from "@/lib/story-build";
import type { StoryTopic } from "@/lib/story-topics";
import { toStoryView, type StoryView } from "@/lib/stories";

export const STORY_CACHE_TAG = "stories";
const VISIBLE_DAYS = 30;
const MAX_LIMIT = 100;
/** As many as /news can page through. */
const INDEX_LIMIT = 500;

export type StorySort = "hot" | "new";
export type StoryQuery = { topic?: StoryTopic; sort?: StorySort; limit?: number; offset?: number; keepLastGood?: boolean };
export type StoryFeed = { stories: StoryView[]; hasMore: boolean; error: string | null };
export type StoryResult = { story: StoryView | null; error: string | null };
export type StorySitemapRow = { slug: string; lastPublishedAt: string };
export type AdminStory = { id: number; slug: string; title: string; publisherCount: number; hidden: boolean; explanation: "shown" | "hidden" | null };

/** storyScore in SQL, for the admin list. */
const hotScore = sql`(${stories.rankWeight} - ${POINTS_OFFSET}) / power(greatest(0, extract(epoch from (now() - ${stories.firstPublishedAt})) / 3600) + ${STORY_AGE_OFFSET_HOURS}, ${GRAVITY})`;
export const hasCoverage = sql`exists (select 1 from ${items} where ${items.storyId} = ${stories.id} and ${items.status} <> 'rejected')`;

const recentOnly = () => gte(stories.lastPublishedAt, new Date(Date.now() - VISIBLE_DAYS * 86_400_000));

function describe(error: unknown): string {
  const message = errorMessage(error);
  console.error("[story-queries]", message);
  return message;
}

async function withCoverage(rows: { id: number; slug: string; topics: string[] }[]): Promise<StoryView[]> {
  if (rows.length === 0) return [];
  const members = await getDb()
    .select({ ...storyItemSelection, storyId: items.storyId })
    .from(items)
    .where(and(inArray(items.storyId, rows.map((row) => row.id)), ne(items.status, "rejected")));
  return rows.flatMap((row) => toStoryView(row, members.filter((member) => member.storyId === row.id)) ?? []);
}

/** Named stories in the order given, without any that are hidden or have no reports left. */
export async function readStoriesById(ids: number[]): Promise<StoryView[]> {
  if (ids.length === 0) return [];
  const rows = await getDb()
    .select({ id: stories.id, slug: stories.slug, topics: stories.topics })
    .from(stories)
    .where(and(inArray(stories.id, ids), isNull(stories.hiddenAt)));
  const views = await withCoverage(rows);
  return ids.flatMap((id) => views.find((story) => story.id === id) ?? []);
}

export type IndexedStory = { story: StoryView; rankWeight: number };

/**
 * Every story /news can reach, in one cache entry. Ranking, filtering and paging then
 * happen per request: pages agree with each other, order keeps moving with the clock,
 * and a crawler walking every topic and page never wakes the database.
 */
async function loadIndex(): Promise<IndexedStory[]> {
  return unstable_cache(
    async () => {
      const rows = await getDb()
        .select({ id: stories.id, slug: stories.slug, topics: stories.topics, rankWeight: stories.rankWeight })
        .from(stories)
        .where(and(isNull(stories.hiddenAt), recentOnly(), hasCoverage))
        .orderBy(desc(stories.lastPublishedAt), desc(stories.id))
        .limit(INDEX_LIMIT);
      const weights = new Map(rows.map((row) => [row.id, row.rankWeight]));
      return (await withCoverage(rows)).map((story) => ({ story, rankWeight: weights.get(story.id)! }));
    },
    ["stories", "index"],
    { revalidate: DATA_CACHE_SECONDS, tags: [STORY_CACHE_TAG] },
  )();
}

const byRank = (index: IndexedStory[], sort: StorySort, now: Date): IndexedStory[] =>
  index
    .map((entry) => ({
      entry,
      rank: sort === "new" ? Date.parse(entry.story.firstPublishedAt) : storyScore(entry.rankWeight, new Date(entry.story.firstPublishedAt), now),
    }))
    // The id breaks ties, so pages never repeat or skip a story.
    .sort((a, b) => b.rank - a.rank || b.entry.story.id - a.entry.story.id)
    .map(({ entry }) => entry);

/** The top stories with their weights, for ordering again to suit a reader. Fails like getStories. */
export async function getTopStories({ limit, keepLastGood = false }: { limit: number; keepLastGood?: boolean }): Promise<{ entries: IndexedStory[]; error: string | null }> {
  try {
    return { entries: byRank(await loadIndex(), "hot", new Date()).slice(0, limit), error: null };
  } catch (error) {
    if (keepLastGood && shouldFailOnDatabaseError()) throw error;
    return { entries: [], error: describe(error) };
  }
}

/**
 * Returns an error rather than throwing, so "nothing yet" and "database down" look
 * different. Statically cached pages pass `keepLastGood`: there, throwing on a
 * deployment makes Next keep serving the last good page instead of caching the outage.
 */
export async function getStories({ topic, sort = "hot", limit = 20, offset = 0, keepLastGood = false }: StoryQuery = {}): Promise<StoryFeed> {
  const size = Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
  try {
    const index = (await loadIndex()).filter(({ story }) => !topic || story.topics.includes(topic));
    const ranked = byRank(index, sort, new Date());
    return { stories: ranked.slice(offset, offset + size).map(({ story }) => story), hasMore: ranked.length > offset + size, error: null };
  } catch (error) {
    if (keepLastGood && shouldFailOnDatabaseError()) throw error;
    return { stories: [], hasMore: false, error: describe(error) };
  }
}

export async function getStory(slug: string): Promise<StoryResult> {
  try {
    const indexed = (await loadIndex()).find(({ story }) => story.slug === slug);
    if (indexed) return { story: indexed.story, error: null };
    // Older than the index, hidden, or never existed.
    const story = await unstable_cache(
      async () => {
        const rows = await getDb()
          .select({ id: stories.id, slug: stories.slug, topics: stories.topics })
          .from(stories)
          .where(and(eq(stories.slug, slug), isNull(stories.hiddenAt)))
          .limit(1);
        return (await withCoverage(rows))[0] ?? null;
      },
      ["story", slug],
      { revalidate: DATA_CACHE_SECONDS, tags: [STORY_CACHE_TAG] },
    )();
    return { story, error: null };
  } catch (error) {
    return { story: null, error: describe(error) };
  }
}

/** Recent stories with a report at an address that `matches`, newest first. Empty when they cannot be read. */
export async function getStoriesLinking(matches: (url: string) => boolean): Promise<StoryView[]> {
  try {
    return (await loadIndex()).map(({ story }) => story).filter((story) => story.coverage.some(({ url }) => matches(url)));
  } catch (error) {
    describe(error);
    return [];
  }
}

/** Only stories with several publishers: a lone link is too thin to offer search engines. */
export async function getStorySitemap(): Promise<StorySitemapRow[]> {
  try {
    return (await loadIndex())
      .filter(({ story }) => story.publisherCount > 1)
      .map(({ story: { slug, lastPublishedAt } }) => ({ slug, lastPublishedAt }));
  } catch (error) {
    if (shouldFailOnDatabaseError()) throw error;
    describe(error);
    return [];
  }
}

const ADMIN_LIMIT = 40;
const ADMIN_HIDDEN_LIMIT = 100;

/**
 * Uncached. Lists hidden stories first so they can be restored, then the top of the
 * feed. `search` takes headline words or a pasted link and reaches every story.
 */
export async function getAdminStories(search = ""): Promise<{ stories: AdminStory[]; error: string | null }> {
  const term = search.trim().replace(/^.*\/news\//, "").replace(/[?#].*$/, "");
  const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  const matches = term ? or(ilike(stories.title, pattern), ilike(stories.slug, pattern)) : undefined;
  const list = (where: SQL | undefined, limit: number) =>
    getDb()
      .select({
        id: stories.id, slug: stories.slug, title: stories.title, publisherCount: stories.publisherCount, hiddenAt: stories.hiddenAt,
        content: storyExplanations.content, explanationHiddenAt: storyExplanations.hiddenAt,
      })
      .from(stories)
      .leftJoin(storyExplanations, eq(storyExplanations.storyId, stories.id))
      .where(and(matches, where))
      .orderBy(desc(hotScore), desc(stories.id))
      .limit(limit);
  try {
    const [hidden, visible] = await Promise.all([
      list(isNotNull(stories.hiddenAt), ADMIN_HIDDEN_LIMIT),
      list(and(isNull(stories.hiddenAt), term ? undefined : recentOnly()), ADMIN_LIMIT),
    ]);
    const toAdminStory = ({ hiddenAt, content, explanationHiddenAt, ...row }: (typeof hidden)[number]): AdminStory => ({
      ...row,
      hidden: hiddenAt !== null,
      explanation: content ? (explanationHiddenAt ? "hidden" : "shown") : null,
    });
    return { stories: [...hidden, ...visible].map(toAdminStory), error: null };
  } catch (error) {
    return { stories: [], error: describe(error) };
  }
}
