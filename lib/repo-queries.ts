import { and, isNull, sql } from "drizzle-orm";

import { repos } from "@/db/schema";
import { errorMessage } from "@/lib/error-message";
import { cachedRead } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import type { RepoCategory, RepoView } from "@/lib/repos";

export const REPO_CACHE_TAG = "repos";

export type RepoList = { repos: RepoView[]; checkedAt: string | null; error: string | null };

/** Every project the latest sync kept, in one cache entry. The page ranks and filters from it. */
export async function getRepos({ keepLastGood = false } = {}): Promise<RepoList> {
  try {
    const { rows, checkedAt } = await cachedRead(["repos", "index"], REPO_CACHE_TAG, async () => {
      const found = await getDb()
        .select()
        .from(repos)
        .where(and(isNull(repos.hiddenAt), sql`${repos.seenAt} = (select max(seen_at) from ${repos})`));
      return {
        checkedAt: found[0]?.seenAt.toISOString() ?? null,
        rows: found.map(({ id, name, url, description, category, language, license, stars, starHistory, createdAt, pushedAt }): RepoView => ({
          id, name, url, description, language, license, stars, starHistory,
          category: category as RepoCategory, createdAt: createdAt.toISOString(), pushedAt: pushedAt.toISOString(),
        })),
      };
    });
    return { repos: rows, checkedAt, error: null };
  } catch (error) {
    if (keepLastGood && shouldFailOnDatabaseError()) throw error;
    const message = errorMessage(error);
    console.error("[repo-queries]", message);
    return { repos: [], checkedAt: null, error: message };
  }
}
