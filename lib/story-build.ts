import { and, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";

import { items, stories, type NewStory } from "@/db/schema";
import type { Database } from "@/lib/db";
import { groupStories, STORY_WINDOW_HOURS } from "@/lib/story-cluster";
import { isAiStory } from "@/lib/story-relevance";
import { byTime, describeStory, itemTime, storySlug, type StoryItem } from "@/lib/stories";

/** How far back an ungrouped item can still join or start a story. */
const CANDIDATE_DAYS = 14;
const MAX_CANDIDATES = 1_500;
const CHUNK_SIZE = 200;
const HOUR_MS = 3_600_000;

export const storyItemSelection = {
  id: items.id,
  title: items.title,
  url: items.url,
  urlHash: items.urlHash,
  summary: items.summary,
  source: items.source,
  sourceSlug: items.sourceSlug,
  sourceWeight: items.sourceWeight,
  points: items.points,
  publishedAt: items.publishedAt,
  firstSeen: items.firstSeen,
  rawJson: items.rawJson,
} as const;

type Candidate = { title: string; summary: string | null; publishedAt: Date; item: StoryItem };

const toCandidate = (item: StoryItem): Candidate => ({
  title: item.title,
  summary: item.summary,
  publishedAt: itemTime(item),
  item,
});

export type StoryBuildResult = { considered: number; relevant: number; stories: number; created: number };

/** Recomputes one story after a report in it was rejected or restored. */
export async function refreshStory(db: Database, storyId: number): Promise<void> {
  const members = await db
    .select(storyItemSelection)
    .from(items)
    .where(and(eq(items.storyId, storyId), ne(items.status, "rejected")));
  // With none left the story is already off the site; keep its row for the permalink.
  if (members.length > 0) await db.update(stories).set(describeStory(members)).where(eq(stories.id, storyId));
}

/**
 * Groups new items into stories and refreshes recent ones. Safe to run twice or
 * overlap: slugs come from the earliest member, so a repeat run lands on the same row,
 * and an item is only ever claimed while it belongs to no story. Each statement is
 * atomic on its own because the production driver has no multi-step transactions.
 */
export async function buildStories(db: Database, now = new Date()): Promise<StoryBuildResult> {
  const since = new Date(now.getTime() - CANDIDATE_DAYS * 24 * HOUR_MS);
  const published = sql`coalesce(${items.publishedAt}, ${items.firstSeen})`;

  const loose = await db
    .select(storyItemSelection)
    .from(items)
    .where(and(or(eq(items.type, "news"), eq(items.sourceSlug, "github-releases")), ne(items.status, "rejected"), isNull(items.storyId), gte(published, since)))
    .orderBy(sql`${published} desc`)
    .limit(MAX_CANDIDATES);
  const relevant = loose.filter(isAiStory);

  const recent = await db
    .select({ id: stories.id, slug: stories.slug })
    .from(stories)
    .where(gte(stories.lastPublishedAt, new Date(since.getTime() - STORY_WINDOW_HOURS * HOUR_MS)));
  const members =
    recent.length === 0
      ? []
      : await db
          .select({ ...storyItemSelection, storyId: items.storyId })
          .from(items)
          .where(and(inArray(items.storyId, recent.map((story) => story.id)), ne(items.status, "rejected")));

  const existing = recent
    .map((story) => ({
      id: story.slug,
      members: members.filter((member) => member.storyId === story.id).map(toCandidate),
    }))
    // A story whose items were all rejected must not attract new ones.
    .filter((story) => story.members.length > 0);

  const groups = groupStories(relevant.map(toCandidate), existing).map((group) => {
    const groupItems = group.members.map((member) => member.item).sort(byTime);
    const facts = describeStory(groupItems);
    return { isNew: group.id === null, slug: group.id ?? storySlug(facts.title, groupItems[0].urlHash), facts, groupItems };
  });

  const looseIds = new Set(relevant.map((item) => item.id));
  for (let i = 0; i < groups.length; i += CHUNK_SIZE) {
    const batch = groups.slice(i, i + CHUNK_SIZE);
    const saved = await db
      .insert(stories)
      .values(batch.map(({ slug, facts }): NewStory => ({ slug, ...facts })))
      .onConflictDoUpdate({
        target: stories.slug,
        set: {
          title: sql`excluded.title`,
          topics: sql`excluded.topics`,
          publisherCount: sql`excluded.publisher_count`,
          rankWeight: sql`excluded.rank_weight`,
          firstPublishedAt: sql`excluded.first_published_at`,
          lastPublishedAt: sql`excluded.last_published_at`,
        },
      })
      .returning({ id: stories.id, slug: stories.slug });

    const idBySlug = new Map(saved.map((story) => [story.slug, story.id]));
    const links = batch.flatMap(({ slug, groupItems }) =>
      groupItems.filter((item) => looseIds.has(item.id)).map((item) => ({ id: item.id, story_id: idBySlug.get(slug) })),
    );
    if (links.length > 0) {
      await db.execute(sql`
        update items set story_id = link.story_id
          from jsonb_to_recordset(${JSON.stringify(links)}::jsonb) as link(id int, story_id int)
         where items.id = link.id and items.story_id is null and items.status <> 'rejected'
      `);
    }
  }

  return {
    considered: loose.length,
    relevant: relevant.length,
    stories: groups.length,
    created: groups.filter((group) => group.isNew).length,
  };
}
