import { sql } from "drizzle-orm";

import { repos } from "@/db/schema";
import { searchProjects } from "@/lib/adapters/github";
import type { Database } from "@/lib/db";
import { addStarPoint, categorise, passesRules, type RepoCandidate } from "@/lib/repos";

export type RepoSyncResult = { found: number; listed: number };

/**
 * Saves today's projects that pass the rules, with today's star count. One statement, safe
 * to repeat. A project that stops passing keeps its history but leaves the page, because
 * the page shows only what the latest sync saw.
 */
export async function syncRepos(db: Database, now = new Date(), search: (now: Date) => Promise<RepoCandidate[]> = searchProjects): Promise<RepoSyncResult> {
  const found = await search(now);
  const passing = found.filter((repo) => passesRules(repo, now));
  // Saving nothing keeps yesterday's list, which beats an empty page.
  if (passing.length === 0) throw new Error(`None of ${found.length} projects passed the rules`);

  const known = await db.select({ id: repos.id, starHistory: repos.starHistory }).from(repos);
  const history = new Map(known.map((repo) => [repo.id, repo.starHistory]));
  const date = now.toISOString().slice(0, 10);
  const rows = passing.map(({ topics, ...repo }) => ({
    ...repo,
    category: categorise({ ...repo, topics }),
    starHistory: addStarPoint(history.get(repo.id) ?? [], { date, stars: repo.stars }),
    seenAt: now,
  }));
  await db
    .insert(repos)
    .values(rows)
    .onConflictDoUpdate({
      target: repos.id,
      set: {
        name: sql`excluded.name`, url: sql`excluded.url`, description: sql`excluded.description`, category: sql`excluded.category`,
        language: sql`excluded.language`, license: sql`excluded.license`, stars: sql`excluded.stars`, starHistory: sql`excluded.star_history`,
        pushedAt: sql`excluded.pushed_at`, seenAt: sql`excluded.seen_at`,
      },
    });
  return { found: found.length, listed: rows.length };
}
