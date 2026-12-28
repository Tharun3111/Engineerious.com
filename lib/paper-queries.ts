import { and, desc, eq, gte, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import { papers } from "@/db/schema";
import { errorMessage } from "@/lib/error-message";
import { cachedRead } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { explanationsEnabled } from "@/lib/explain";
import { PERIODS, type PaperView } from "@/lib/papers";

export const PAPER_CACHE_TAG = "papers";
const INDEX_DAYS = 120;
/** With abstracts, about 1 MB. Next refuses a cache entry over 2 MB. */
const INDEX_LIMIT = 400;
/** More than a list shows, so taking one down leaves another to fill its place. */
const PER_GROUP = 60;

const selection = {
  id: papers.id, title: papers.title, abstract: papers.abstract, authors: papers.authors, publishedAt: papers.publishedAt,
  listedOn: papers.listedOn, votes: papers.votes, repoUrl: papers.repoUrl, summary: papers.summary,
};

/**
 * Which papers a list could need. Every view is made of these groups: this week or earlier this
 * month, with code or without. So the top of each group holds the top of every view. The first
 * paper of each day is kept too, because periods count back from the newest day.
 */
function placesInLists(since: string) {
  const [week, month] = PERIODS;
  const newest = sql`(select max(${papers.listedOn}) from ${papers} where ${papers.hiddenAt} is null)`;
  const group = sql`${papers.listedOn} > ${newest} - ${week.days}::int, ${papers.repoUrl} is not null`;
  return getDb()
    .select({
      id: papers.id,
      place: sql<number>`row_number() over (partition by ${group} order by ${papers.votes} desc, ${papers.listedOn} desc, ${papers.id} desc)`.as("place"),
      dayPlace: sql<number>`row_number() over (partition by ${papers.listedOn} order by ${papers.votes} desc, ${papers.id} desc)`.as("day_place"),
    })
    .from(papers)
    .where(and(isNull(papers.hiddenAt), gte(papers.listedOn, since), sql`${papers.listedOn} > ${newest} - ${month.days}::int`))
    .as("places");
}

/** The admin switch for AI text covers these too. */
async function withSwitch(rows: (Omit<PaperView, "publishedAt"> & { publishedAt: Date })[]): Promise<PaperView[]> {
  const enabled = await explanationsEnabled(getDb());
  return rows.map((row) => ({ ...row, publishedAt: row.publishedAt.toISOString(), summary: enabled ? row.summary : null }));
}

function describe(error: unknown): string {
  const message = errorMessage(error);
  console.error("[paper-queries]", message);
  return message;
}

/** Every paper a list shows, and those we have summarised, in one cache entry. Pages rank and filter from it. */
export async function getPapers({ keepLastGood = false } = {}): Promise<{ papers: PaperView[]; error: string | null }> {
  try {
    const found = await cachedRead(["papers", "index", "by-group"], PAPER_CACHE_TAG, async () => {
      const since = new Date(Date.now() - INDEX_DAYS * 86_400_000).toISOString().slice(0, 10);
      const places = placesInLists(since);
      const inLists = or(lte(places.place, PER_GROUP), eq(places.dayPlace, 1));
      return withSwitch(
        await getDb()
          .select(selection)
          .from(papers)
          .leftJoin(places, eq(places.id, papers.id))
          .where(and(isNull(papers.hiddenAt), gte(papers.listedOn, since), or(inLists, isNotNull(papers.summary))))
          .orderBy(sql`coalesce(${inLists}, false) desc`, desc(papers.listedOn), desc(papers.votes), desc(papers.id))
          .limit(INDEX_LIMIT),
      );
    });
    return { papers: found, error: null };
  } catch (error) {
    if (keepLastGood && shouldFailOnDatabaseError()) throw error;
    return { papers: [], error: describe(error) };
  }
}

export async function getPaper(id: string): Promise<{ paper: PaperView | null; error: string | null }> {
  const { papers: recent, error } = await getPapers();
  const indexed = recent.find((paper) => paper.id === id);
  if (indexed || error) return { paper: indexed ?? null, error };
  try {
    const [old] = await cachedRead(["paper", id], PAPER_CACHE_TAG, async () =>
      withSwitch(await getDb().select(selection).from(papers).where(and(eq(papers.id, id), isNull(papers.hiddenAt)))),
    );
    return { paper: old ?? null, error: null };
  } catch (cause) {
    return { paper: null, error: describe(cause) };
  }
}
