import { and, desc, eq, gte, isNull } from "drizzle-orm";

import { papers } from "@/db/schema";
import { errorMessage } from "@/lib/error-message";
import { cachedRead } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import { explanationsEnabled } from "@/lib/explain";
import type { PaperView } from "@/lib/papers";

export const PAPER_CACHE_TAG = "papers";
const INDEX_DAYS = 120;
/** With abstracts, about 1 MB. Next refuses a cache entry over 2 MB. */
const INDEX_LIMIT = 400;

const selection = {
  id: papers.id, title: papers.title, abstract: papers.abstract, authors: papers.authors, publishedAt: papers.publishedAt,
  listedOn: papers.listedOn, votes: papers.votes, repoUrl: papers.repoUrl, summary: papers.summary,
};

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

/** The most popular recent papers, in one cache entry. Pages rank and filter from it. */
export async function getPapers({ keepLastGood = false } = {}): Promise<{ papers: PaperView[]; error: string | null }> {
  try {
    const found = await cachedRead(["papers", "index"], PAPER_CACHE_TAG, async () => {
      const since = new Date(Date.now() - INDEX_DAYS * 86_400_000).toISOString().slice(0, 10);
      return withSwitch(
        await getDb().select(selection).from(papers).where(and(isNull(papers.hiddenAt), gte(papers.listedOn, since))).orderBy(desc(papers.listedOn), desc(papers.votes), desc(papers.id)).limit(INDEX_LIMIT),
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
