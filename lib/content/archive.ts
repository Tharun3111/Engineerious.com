import { desc } from "drizzle-orm";

import { digests as digestsTable, type Item } from "@/db/schema";
import { cachedRead } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { getAllDbPosts, getPublishedPosts, isVisible, type BlogPost } from "@/lib/content/blog";
import { FEED_CACHE_TAG, getActiveDates, getItemsForDate } from "@/lib/queries";

export type ArchiveDay = { date: string; posts: BlogPost[] };

/**
 * Chicago-anchored digest dates whose post is currently visible. Deliberately does
 * NOT filter the SQL query by digests.status — that column is a date index only,
 * never a second visibility gate (see isVisible() in lib/content/blog.ts for why:
 * the admin approve route writes posts.draft/authenticityStatus and digests.status
 * in separate, non-atomic updates, so trusting digests.status alone can show a
 * post the human never actually finished approving, or hide one that's genuinely
 * live). isVisible(post) — checked per row below — is the only real gate.
 *
 * Fetches the digest rows and the full posts table ONCE and joins in memory,
 * rather than calling getPost() per digest row — that earlier version re-ran a
 * full, unfiltered `select * from posts` for every single digest row (an N+1
 * that re-fires on every /archive, /archive/[date], and /sitemap.xml request).
 */
async function getVisiblePipelineDays(): Promise<{ date: string; post: BlogPost }[]> {
  try {
    const [rows, dbPosts] = await Promise.all([
      cachedRead(["archive", "digest-dates"], FEED_CACHE_TAG, () =>
        getDb()
          .select({ date: digestsTable.date, blogPostSlug: digestsTable.blogPostSlug })
          .from(digestsTable)
          .orderBy(desc(digestsTable.date)),
      ),
      getAllDbPosts(),
    ]);
    const bySlug = new Map(dbPosts.map((post) => [post.slug, post]));

    const entries: { date: string; post: BlogPost }[] = [];
    for (const row of rows) {
      if (!row.blogPostSlug) continue;
      const post = bySlug.get(row.blogPostSlug);
      if (post && isVisible(post)) entries.push({ date: row.date, post });
    }
    return entries;
  } catch (error) {
    console.error("[archive] could not load pipeline digest dates:", error);
    if (shouldFailOnDatabaseError()) throw error;
    return [];
  }
}

/** Human-authored MDX posts only — DB-native posts are already covered via digests.date. */
async function getVisibleMdxDays(): Promise<{ date: string; post: BlogPost }[]> {
  const posts = await getPublishedPosts();
  return posts
    .filter((p) => p.source === "mdx")
    .map((p) => ({ date: p.date.toISOString().slice(0, 10), post: p }));
}

export async function getArchiveIndex(): Promise<ArchiveDay[]> {
  const [pipeline, mdx] = await Promise.all([getVisiblePipelineDays(), getVisibleMdxDays()]);
  const byDate = new Map<string, BlogPost[]>();
  for (const { date, post } of [...pipeline, ...mdx]) {
    const posts = byDate.get(date) ?? [];
    posts.push(post);
    byDate.set(date, posts);
  }
  return Array.from(byDate.entries())
    .map(([date, posts]) => ({ date, posts }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

export function isValidArchiveDate(date: string): boolean {
  return DATE_FORMAT.test(date);
}

/**
 * Every Chicago calendar date with anything to show on the archive calendar —
 * union of ingested-item dates (getActiveDates) and blog/digest dates. The union
 * matters because a hand-written MDX post can carry a date with no corresponding
 * ingested items, and vice versa in the pipeline's early days.
 */
export async function getAllActiveArchiveDates(): Promise<Set<string>> {
  const { activeDates } = await getArchiveCalendarData();
  return activeDates;
}

/**
 * Both sets the calendar needs, from one pass over the same two queries
 * getAllActiveArchiveDates already ran. `postDates` is the subset that has a
 * published blog post, so a cell can say "there's writing here" rather than
 * only "this day is clickable" — the calendar's one piece of information
 * scent, and free because getArchiveIndex() was already being awaited.
 */
export async function getArchiveCalendarData(): Promise<{
  activeDates: Set<string>;
  postDates: Set<string>;
}> {
  const [itemDates, index] = await Promise.all([getActiveDates(), getArchiveIndex()]);
  const activeDates = new Set(itemDates);
  const postDates = new Set<string>();
  // Every indexed day has at least one post.
  for (const { date } of index) {
    activeDates.add(date);
    postDates.add(date);
  }
  return { activeDates, postDates };
}

export type ArchiveDayDetail = { date: string; posts: BlogPost[]; items: Item[] };

export async function getArchiveDay(date: string): Promise<ArchiveDayDetail | null> {
  if (!isValidArchiveDate(date)) return null;
  const [index, itemsResult] = await Promise.all([getArchiveIndex(), getItemsForDate(date)]);
  const posts = index.find((d) => d.date === date)?.posts ?? [];
  const dayItems = itemsResult.items;
  if (posts.length === 0 && dayItems.length === 0) return null;
  return { date, posts, items: dayItems };
}
