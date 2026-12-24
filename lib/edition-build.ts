import { and, desc, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";

import { dailyEditions, stories, storyExplanations } from "@/db/schema";
import type { Database } from "@/lib/db";
import { explanationsEnabled } from "@/lib/explain";
import { MIN_EXPLAINED } from "@/lib/explanations";
import { storyScore } from "@/lib/ranking";

const HOUR_MS = 3_600_000;
/** Longer than a day, so a late run does not lose the morning. */
const WINDOW_HOURS = 36;
const MAX_STORIES = 7;
/** Fewer than this is not an edition. */
const MIN_STORIES = 3;
const MAX_CANDIDATES = 200;
const PAST_EDITIONS = 7;

export type EditionBuildResult = { date: string; stories: number; explained: number; saved: boolean };

/**
 * Picks the day's top stories. Explained ones are preferred, because they are what the
 * edition is for; without enough of them it lists headlines. A second run on the same
 * day only replaces the edition when it can offer more explained stories.
 */
export async function buildEdition(db: Database, now = new Date()): Promise<EditionBuildResult> {
  const date = now.toISOString().slice(0, 10);
  const [recent, past, today, enabled] = await Promise.all([
    db
      .select({ id: stories.id, rankWeight: stories.rankWeight, firstPublishedAt: stories.firstPublishedAt })
      .from(stories)
      .where(and(isNull(stories.hiddenAt), gte(stories.lastPublishedAt, new Date(now.getTime() - WINDOW_HOURS * HOUR_MS))))
      .orderBy(desc(stories.rankWeight), desc(stories.id))
      .limit(MAX_CANDIDATES),
    db.select({ storyIds: dailyEditions.storyIds }).from(dailyEditions).where(lt(dailyEditions.date, date)).orderBy(desc(dailyEditions.date)).limit(PAST_EDITIONS),
    db.select({ storyIds: dailyEditions.storyIds }).from(dailyEditions).where(eq(dailyEditions.date, date)),
    explanationsEnabled(db),
  ]);
  const seen = new Set(past.flatMap((edition) => edition.storyIds));
  const current = today[0]?.storyIds ?? [];

  const ids = [...new Set([...recent.map((story) => story.id), ...current])];
  const rows =
    enabled && ids.length > 0
      ? await db
          .select({ id: storyExplanations.storyId })
          .from(storyExplanations)
          .where(and(inArray(storyExplanations.storyId, ids), isNotNull(storyExplanations.content), isNull(storyExplanations.hiddenAt)))
      : [];
  const explained = new Set(rows.map((row) => row.id));
  const countExplained = (list: number[]) => list.filter((id) => explained.has(id)).length;

  const ranked = recent
    .filter((story) => !seen.has(story.id))
    .sort((a, b) => storyScore(b.rankWeight, b.firstPublishedAt, now) - storyScore(a.rankWeight, a.firstPublishedAt, now))
    .map((story) => story.id);
  const withText = ranked.filter((id) => explained.has(id));
  const picked = (withText.length >= MIN_EXPLAINED ? withText : ranked).slice(0, MAX_STORIES);

  const better = current.length === 0 || countExplained(picked) > countExplained(current);
  if (picked.length < MIN_STORIES || !better) {
    return { date, stories: current.length, explained: countExplained(current), saved: false };
  }
  await db
    .insert(dailyEditions)
    .values({ date, storyIds: picked })
    .onConflictDoUpdate({ target: dailyEditions.date, set: { storyIds: picked } });
  return { date, stories: picked.length, explained: countExplained(picked), saved: true };
}
