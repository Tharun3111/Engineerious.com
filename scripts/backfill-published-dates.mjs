#!/usr/bin/env node
/**
 * Backfill posts.published_at from the digest's editorial date.
 *
 * WHY. Approving a digest used to stamp `publishedAt: now`, so a reviewed backlog
 * collapsed: four digests approved in one sitting all received the same instant.
 * /blog (which renders publishedAt) showed four posts dated 2026-08-21 about one
 * incident, while /archive (which groups by digests.date) correctly spread them
 * across 08-16..08-21. The same post carried two different dates depending on which
 * page you were on, RSS emitted four items nine seconds apart with slugs backdated
 * six days, and sitemap lastmod tracked the approval click rather than the content.
 *
 * app/api/admin/digests/route.ts now writes the editorial date going forward. This
 * repairs the rows approved before that fix.
 *
 * DRY RUN BY DEFAULT. Prints the exact rows it would change and exits without
 * writing. Pass --apply to commit the update.
 *
 *   node scripts/backfill-published-dates.mjs                  # show the diff
 *   node scripts/backfill-published-dates.mjs --apply          # write it
 *
 * Requires DATABASE_URL. Against Neon, use the pooled connection string.
 */
import { join } from "node:path";

import pg from "pg";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(join(process.cwd(), file)); // Never replaces a value that is already set.
  } catch {
    // Next candidate.
  }
}

const apply = process.argv.includes("--apply");

if (!process.env.DATABASE_URL) {
  console.error("\n  DATABASE_URL is not set (checked env, .env.local, .env).\n");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: !/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL),
});

// Noon UTC keeps the rendered calendar day stable either side of the Chicago
// offset, matching what the approve route now writes.
const SELECT = `
  SELECT p.slug,
         p.published_at                      AS current_published_at,
         (d.date + TIME '12:00') AT TIME ZONE 'UTC' AS editorial_at
    FROM digests d
    JOIN posts   p ON p.slug = d.blog_post_slug
   WHERE p.published_at IS DISTINCT FROM (d.date + TIME '12:00') AT TIME ZONE 'UTC'
   ORDER BY d.date
`;

const day = (value) => value?.toISOString().slice(0, 10) ?? "null";

try {
  await client.connect();
  const { rows } = await client.query(SELECT);

  if (rows.length === 0) {
    console.log("\n  Nothing to change — every post already carries its digest's editorial date.\n");
  } else {
    console.log(`\n  ${rows.length} post(s) would change:\n`);
    for (const row of rows) {
      console.log(`    ${row.slug}`);
      console.log(`      ${day(row.current_published_at)}  ->  ${day(row.editorial_at)}`);
    }
  }

  if (rows.length > 0 && !apply) {
    console.log("\n  Dry run. Re-run with --apply to write these changes.\n");
  } else if (rows.length > 0) {
    // Single statement, so a failure part-way cannot leave the table half-migrated.
    const { rowCount } = await client.query(`
      UPDATE posts p
         SET published_at = (d.date + TIME '12:00') AT TIME ZONE 'UTC',
             updated_at   = now()
        FROM digests d
       WHERE d.blog_post_slug = p.slug
         AND p.published_at IS DISTINCT FROM (d.date + TIME '12:00') AT TIME ZONE 'UTC'
    `);
    console.log(`\n  Updated ${rowCount} post(s).`);
    console.log("  Public pages keep the old dates for up to a day, or until the next deploy.\n");
  }
} catch (error) {
  // node-postgres reports a refused connection as an AggregateError with an empty
  // message; the real causes hang off `.errors`.
  const causes = error instanceof AggregateError ? error.errors : [error];
  console.error(`\n  Backfill failed: ${causes.map((cause) => cause.message).join("; ")}\n`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
