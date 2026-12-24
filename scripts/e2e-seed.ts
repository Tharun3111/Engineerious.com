/**
 * Fixture content for the browser tests, so no test skips for lack of data.
 * Writes only to a local database whose name ends in "_test".
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { digests, posts } from "@/db/schema";
import { parsePublishedDailyBrief } from "@/lib/daily-brief";
import { assertTestDatabase } from "@/lib/test-database";
import { makeDailyBrief } from "@/tests/daily-fixtures";

const POST_COUNT = 23; // One more than a page of the archive (20), with room for the pager.
const DAILY_DATE = "2026-08-25";

const body = [
  "Browser-test fixture. Not a real article.",
  "## First section\n\nText long enough to scroll past the heading.",
  "## Second section\n\n```ts\nconst answer: number = 42;\n```",
  "## Third section\n\n- One\n- Two",
].join("\n\n");

async function main() {
  const pool = new Pool({ connectionString: assertTestDatabase(process.env.TEST_DATABASE_URL) });
  try {
    const db = drizzle(pool);
    const rows = Array.from({ length: POST_COUNT }, (_, index) => {
      const day = new Date(Date.UTC(2026, 6, 1 + index));
      return {
        slug: `e2e-fixture-${index + 1}`,
        title: `Fixture article ${index + 1}`,
        dek: "Placeholder used only by browser tests.",
        pillar: "mcp",
        publishedAt: day,
        body,
        draft: false,
        format: "article",
        origin: "human",
        sourceStatus: "primary",
        testedStatus: "not_tested",
        authenticityStatus: "verified",
        tags: ["fixture"],
        reviewedBy: "Fixture Reviewer",
        reviewedAt: day,
      };
    });
    await db.insert(posts).values(rows).onConflictDoNothing();

    const brief = makeDailyBrief({ date: DAILY_DATE });
    await db
      .insert(digests)
      .values({
        date: DAILY_DATE,
        status: "published",
        publishedAt: new Date(`${DAILY_DATE}T16:00:00.000Z`),
        dailyPublished: parsePublishedDailyBrief(brief),
      })
      .onConflictDoNothing();
    console.log(`[e2e-seed] ${POST_COUNT} articles and 1 Daily Brief ready`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("[e2e-seed]", error instanceof Error ? error.message : error);
  process.exit(1);
});
