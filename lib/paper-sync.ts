import { sql } from "drizzle-orm";

import { papers } from "@/db/schema";
import type { Database } from "@/lib/db";
import type { SourcePaper } from "@/lib/paper-source";

/** One statement, safe to repeat. Votes only rise; a rewritten abstract discards the summary made from the old one. */
export async function savePapers(db: Database, found: readonly SourcePaper[]): Promise<number> {
  const unlessRewritten = (column: typeof papers.summary | typeof papers.summaryModel | typeof papers.summarisedAt | typeof papers.error) =>
    sql`case when ${papers.abstract} = excluded.abstract then ${column} end`;
  const saved = await db
    .insert(papers)
    .values([...found])
    .onConflictDoUpdate({
      target: papers.id,
      set: {
        title: sql`excluded.title`,
        abstract: sql`excluded.abstract`,
        authors: sql`excluded.authors`,
        votes: sql`greatest(${papers.votes}, excluded.votes)`,
        repoUrl: sql`coalesce(excluded.repo_url, ${papers.repoUrl})`,
        summary: unlessRewritten(papers.summary),
        summaryModel: unlessRewritten(papers.summaryModel),
        summarisedAt: unlessRewritten(papers.summarisedAt),
        error: unlessRewritten(papers.error),
        attempts: sql`case when ${papers.abstract} = excluded.abstract then ${papers.attempts} else 0 end`,
      },
    })
    .returning({ id: papers.id });
  return saved.length;
}
