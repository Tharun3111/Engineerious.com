import { and, desc, eq, gte, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";

import { dailyEditions, papers, stories, storyExplanations, storyReports, type StoryExplanationContent } from "@/db/schema";
import { errorMessage } from "@/lib/error-message";
import { cachedRead } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { explanationsEnabled } from "@/lib/explain";
import { toExplanationView, type ExplanationView } from "@/lib/explanations";
import { readStoriesById, STORY_CACHE_TAG } from "@/lib/story-queries";
import type { StoryView } from "@/lib/stories";

const DAY_MS = 86_400_000;
/** Shared entries cover every story still in the news feed; see VISIBLE_DAYS in story-queries. */
const SHARED_DAYS = 30;
/** Next refuses entries over 2 MB. A month at the daily cap is about that, so it is split. */
const SHARED_PARTS = 4;
const ARCHIVE_LIMIT = 100;
const HEADLINES = 3;

type Stored = { storyId: number; content: StoryExplanationContent; updatedAt: string };

export type EditionStory = { story: StoryView; explanation: ExplanationView | null };
export type Edition = { date: string; createdAt: string; stories: EditionStory[] };
export type EditionSummary = { date: string; createdAt: string; storyCount: number; explainedCount: number; headlines: string[] };
export type OpenReport = { id: number; title: string; href: string; reason: string; note: string | null; createdAt: Date };

async function readStored(filter: SQL | undefined): Promise<Stored[]> {
  const db = getDb();
  if (!(await explanationsEnabled(db))) return [];
  const rows = await db
    .select({ storyId: storyExplanations.storyId, content: storyExplanations.content, updatedAt: storyExplanations.updatedAt })
    .from(storyExplanations)
    .innerJoin(stories, eq(stories.id, storyExplanations.storyId))
    .where(and(filter, isNotNull(storyExplanations.content), isNull(storyExplanations.hiddenAt)));
  return rows.map((row) => ({ storyId: row.storyId, content: row.content!, updatedAt: row.updatedAt.toISOString() }));
}

const view = (stored: Stored | undefined, story: StoryView) => (stored ? toExplanationView(stored.content, stored.updatedAt, story) : null);

/** Null when there is none to show. A failed read also gives null: the story itself still helps. */
export async function getExplanation(story: StoryView): Promise<ExplanationView | null> {
  try {
    const part = story.id % SHARED_PARTS;
    const shared = await cachedRead(["explanations", "recent", String(part)], STORY_CACHE_TAG, () =>
      readStored(and(sql`${stories.id} % ${SHARED_PARTS} = ${part}`, gte(stories.lastPublishedAt, new Date(Date.now() - SHARED_DAYS * DAY_MS)))),
    );
    const found = shared.find((row) => row.storyId === story.id);
    // The shared entry can be a day old, so allow a day before calling a story old.
    if (found || Date.parse(story.lastPublishedAt) > Date.now() - (SHARED_DAYS - 1) * DAY_MS) return view(found, story);
    const [old] = await cachedRead(["explanations", "story", String(story.id)], STORY_CACHE_TAG, () => readStored(eq(stories.id, story.id)));
    return view(old, story);
  } catch (error) {
    console.error("[explanations]", errorMessage(error));
    return null;
  }
}

/** The explanations for these stories, by story id, without any that may not be shown. */
export async function readExplanations(shown: readonly StoryView[]): Promise<Map<number, ExplanationView>> {
  if (shown.length === 0) return new Map();
  const stored = await readStored(inArray(stories.id, shown.map(({ id }) => id)));
  return new Map(
    shown.flatMap((story) => {
      const explanation = view(stored.find(({ storyId }) => storyId === story.id), story);
      return explanation ? [[story.id, explanation] as const] : [];
    }),
  );
}

async function readEdition(date: string): Promise<Edition | null> {
  const [row] = await getDb().select().from(dailyEditions).where(eq(dailyEditions.date, date));
  if (!row) return null;
  const [found, stored] = await Promise.all([readStoriesById(row.storyIds), readStored(inArray(stories.id, row.storyIds))]);
  if (found.length === 0) return null;
  return {
    date,
    createdAt: row.createdAt.toISOString(),
    stories: found.map((story) => ({ story, explanation: view(stored.find((entry) => entry.storyId === story.id), story) })),
  };
}

async function readEditionList(): Promise<EditionSummary[]> {
  const rows = await getDb().select().from(dailyEditions).orderBy(desc(dailyEditions.date)).limit(ARCHIVE_LIMIT);
  const ids = [...new Set(rows.flatMap((row) => row.storyIds))];
  if (ids.length === 0) return [];
  const [visible, stored] = await Promise.all([readStoriesById(ids), readStored(inArray(stories.id, ids))]);
  return rows.flatMap((row): EditionSummary[] => {
    const shown = row.storyIds.flatMap((id) => visible.find((story) => story.id === id) ?? []);
    if (shown.length === 0) return [];
    return [{
      date: row.date,
      createdAt: row.createdAt.toISOString(),
      storyCount: shown.length,
      explainedCount: shown.filter((story) => view(stored.find((entry) => entry.storyId === story.id), story)).length,
      headlines: shown.slice(0, HEADLINES).map((story) => story.title),
    }];
  });
}

function describe(error: unknown): string {
  // During a build or in production, failing makes Next keep the last good page.
  if (shouldFailOnDatabaseError()) throw error;
  const message = errorMessage(error);
  console.error("[editions]", message);
  return message;
}

export async function getEdition(date: string): Promise<{ edition: Edition | null; error: string | null }> {
  try {
    return { edition: await cachedRead(["edition", date], STORY_CACHE_TAG, () => readEdition(date)), error: null };
  } catch (error) {
    return { edition: null, error: describe(error) };
  }
}

/** Newest first. */
export async function getEditionList(): Promise<{ editions: EditionSummary[]; error: string | null }> {
  try {
    return { editions: await cachedRead(["edition", "list"], STORY_CACHE_TAG, readEditionList), error: null };
  } catch (error) {
    return { editions: [], error: describe(error) };
  }
}

/** Never cached: an admin must see a report as soon as it arrives. */
export async function getOpenReports(): Promise<{ reports: OpenReport[]; enabled: boolean; error: string | null }> {
  try {
    const [rows, enabled] = await Promise.all([
      getDb()
        .select({
          id: storyReports.id, paperId: papers.id, paperTitle: papers.title, storyTitle: stories.title, slug: stories.slug,
          reason: storyReports.reason, note: storyReports.note, createdAt: storyReports.createdAt,
        })
        .from(storyReports)
        .leftJoin(stories, eq(stories.id, storyReports.storyId))
        .leftJoin(papers, eq(papers.id, storyReports.paperId))
        .where(isNull(storyReports.resolvedAt))
        .orderBy(desc(storyReports.createdAt))
        .limit(ARCHIVE_LIMIT),
      explanationsEnabled(getDb()),
    ]);
    // The database allows only a story or a paper, so one title is always there.
    const reports = rows.map(({ paperId, paperTitle, storyTitle, slug, ...report }): OpenReport => ({
      ...report,
      ...(paperId ? { title: paperTitle!, href: `/papers/${paperId}` } : { title: storyTitle!, href: `/news/${slug}` }),
    }));
    return { reports, enabled, error: null };
  } catch (error) {
    const message = errorMessage(error);
    console.error("[reports]", message);
    return { reports: [], enabled: false, error: message };
  }
}
