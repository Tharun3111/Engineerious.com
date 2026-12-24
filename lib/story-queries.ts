import { and, desc, eq, gte, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { items, stories } from "@/db/schema";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { GRAVITY, POINTS_OFFSET, STORY_AGE_OFFSET_HOURS } from "@/lib/ranking";
import { storyItemSelection } from "@/lib/story-build";
import type { StoryTopic } from "@/lib/story-topics";
import { toStoryView, type StoryView } from "@/lib/stories";

export const STORY_CACHE_TAG = "stories";
const CACHE_SECONDS = 300;
const VISIBLE_DAYS = 30;
const MAX_LIMIT = 100;

export type StorySort = "hot" | "new";
export type StoryQuery = { topic?: StoryTopic; sort?: StorySort; limit?: number; offset?: number; keepLastGood?: boolean };
export type StoryFeed = { stories: StoryView[]; hasMore: boolean; error: string | null };
export type StoryResult = { story: StoryView | null; error: string | null };
export type StorySitemapRow = { slug: string; lastPublishedAt: string };
export type AdminStory = { id: number; slug: string; title: string; publisherCount: number; hidden: boolean };

/** Same decay as lib/ranking.ts, evaluated now rather than stored. */
const hotScore = sql`(${stories.rankWeight} - ${POINTS_OFFSET}) / power(greatest(0, extract(epoch from (now() - ${stories.firstPublishedAt})) / 3600) + ${STORY_AGE_OFFSET_HOURS}, ${GRAVITY})`;
const hasCoverage = sql`exists (select 1 from ${items} where ${items.storyId} = ${stories.id} and ${items.status} <> 'rejected')`;

const recentOnly = () => gte(stories.lastPublishedAt, new Date(Date.now() - VISIBLE_DAYS * 86_400_000));

function describe(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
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

async function queryStories({ topic, sort, limit, offset }: { topic?: StoryTopic; sort: StorySort; limit: number; offset: number }) {
  const conditions: (SQL | undefined)[] = [isNull(stories.hiddenAt), recentOnly(), hasCoverage];
  if (topic) conditions.push(sql`${stories.topics} @> ${JSON.stringify([topic])}::jsonb`);
  const rows = await getDb()
    .select({ id: stories.id, slug: stories.slug, topics: stories.topics })
    .from(stories)
    .where(and(...conditions))
    // The id breaks ties, so pages never repeat or skip a story.
    .orderBy(desc(sort === "new" ? stories.firstPublishedAt : hotScore), desc(stories.id))
    .limit(limit + 1)
    .offset(offset);
  return { stories: await withCoverage(rows.slice(0, limit)), hasMore: rows.length > limit };
}

/**
 * Returns an error rather than throwing, so "nothing yet" and "database down" look
 * different. Statically cached pages pass `keepLastGood`: there, throwing on a
 * deployment makes Next keep serving the last good page instead of caching the outage.
 */
export async function getStories({ topic, sort = "hot", limit = 20, offset = 0, keepLastGood = false }: StoryQuery = {}): Promise<StoryFeed> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
  try {
    const feed = await unstable_cache(
      () => queryStories({ topic, sort, limit: safeLimit, offset }),
      ["stories", topic ?? "all", sort, String(safeLimit), String(offset)],
      { revalidate: CACHE_SECONDS, tags: [STORY_CACHE_TAG] },
    )();
    return { ...feed, error: null };
  } catch (error) {
    if (keepLastGood && shouldFailOnDatabaseError()) throw error;
    return { stories: [], hasMore: false, error: describe(error) };
  }
}

export async function getStory(slug: string): Promise<StoryResult> {
  try {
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
      { revalidate: CACHE_SECONDS, tags: [STORY_CACHE_TAG] },
    )();
    return { story, error: null };
  } catch (error) {
    return { story: null, error: describe(error) };
  }
}

/** Only stories with several publishers: a lone link is too thin to offer search engines. */
export async function getStorySitemap(limit = 500): Promise<StorySitemapRow[]> {
  try {
    const rows = await getDb()
      .select({ slug: stories.slug, lastPublishedAt: stories.lastPublishedAt })
      .from(stories)
      .where(and(isNull(stories.hiddenAt), recentOnly(), hasCoverage, gte(stories.publisherCount, 2)))
      .orderBy(desc(stories.lastPublishedAt))
      .limit(limit);
    return rows.map((row) => ({ slug: row.slug, lastPublishedAt: row.lastPublishedAt.toISOString() }));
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
      .select({ id: stories.id, slug: stories.slug, title: stories.title, publisherCount: stories.publisherCount, hiddenAt: stories.hiddenAt })
      .from(stories)
      .where(and(matches, where))
      .orderBy(desc(hotScore), desc(stories.id))
      .limit(limit);
  try {
    const [hidden, visible] = await Promise.all([
      list(isNotNull(stories.hiddenAt), ADMIN_HIDDEN_LIMIT),
      list(and(isNull(stories.hiddenAt), term ? undefined : recentOnly()), ADMIN_LIMIT),
    ]);
    return { stories: [...hidden, ...visible].map(({ hiddenAt, ...row }) => ({ ...row, hidden: hiddenAt !== null })), error: null };
  } catch (error) {
    return { stories: [], error: describe(error) };
  }
}
