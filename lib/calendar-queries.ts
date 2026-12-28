import { and, eq, gte, isNotNull, isNull, lt } from "drizzle-orm";

import { stories, storyExplanations } from "@/db/schema";
import { addDays, buildDays, coverageBegan, type CalendarData, type CalendarStory, type DateRange } from "@/lib/calendar";
import { cachedRead } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { errorMessage } from "@/lib/error-message";
import { readExplanations } from "@/lib/explanation-queries";
import { getRole, ROLES } from "@/lib/roles";
import { hasCoverage, readStoriesById, STORY_CACHE_TAG } from "@/lib/story-queries";

type Picked = Omit<CalendarData, "today" | "began">;

async function readCalendar({ from, to }: DateRange): Promise<Picked> {
  const rows = await getDb()
    .select({
      id: stories.id, title: stories.title, topics: stories.topics, publishers: stories.publisherCount, weight: stories.rankWeight,
      publishedAt: stories.firstPublishedAt, explained: storyExplanations.storyId,
    })
    .from(stories)
    .leftJoin(storyExplanations, and(eq(storyExplanations.storyId, stories.id), isNotNull(storyExplanations.content), isNull(storyExplanations.hiddenAt)))
    .where(and(isNull(stories.hiddenAt), gte(stories.firstPublishedAt, new Date(from)), lt(stories.firstPublishedAt, new Date(addDays(to, 1))), hasCoverage));
  const candidates = rows.map(({ publishedAt, explained, ...row }) => ({ ...row, date: publishedAt.toISOString().slice(0, 10), explained: explained !== null }));

  const days = buildDays({ from, to }, candidates);
  const views = await readStoriesById([...new Set(days.flatMap(({ picks }) => Object.values(picks).flat()))]);
  const explanations = await readExplanations(views);
  return {
    days,
    stories: views.map((story): CalendarStory => {
      const candidate = candidates.find(({ id }) => id === story.id)!;
      const explanation = explanations.get(story.id);
      const readers = ROLES.filter(({ slug }) => days.some(({ picks }) => picks[slug][0] === story.id)).map(({ slug }) => getRole(slug).audiences[0]);
      return {
        ...candidate, slug: story.slug, title: story.title,
        notes: explanation ? Object.fromEntries(readers.map((key) => [key, explanation[key]])) : {},
      };
    }),
  };
}

/** Statically cached pages use this, so on a deployment a failure throws and Next keeps the last good page. */
export async function getCalendar(range: DateRange, today: string): Promise<{ calendar: CalendarData; error: string | null }> {
  try {
    const picked = await cachedRead(["calendar", range.from, range.to], STORY_CACHE_TAG, () => readCalendar(range));
    return { calendar: { today, began: coverageBegan(picked.days), ...picked }, error: null };
  } catch (error) {
    if (shouldFailOnDatabaseError()) throw error;
    const message = errorMessage(error);
    console.error("[calendar]", message);
    return { calendar: { today, began: null, days: buildDays(range, []), stories: [] }, error: message };
  }
}
