/**
 * Fixture content for the browser tests, so no test skips for lack of data.
 * Writes only to a local database whose name ends in "_test".
 */
import { rmSync } from "node:fs";

import { drizzle } from "drizzle-orm/node-postgres";
import { asc, eq, like, sql } from "drizzle-orm";
import { Pool } from "pg";

import { dailyEditions, digests, items, models, papers, posts, repos, stories, storyExplanations } from "@/db/schema";
import { parseGeneratedDailyBrief, parsePublishedDailyBrief } from "@/lib/daily-brief";
import { buildStories } from "@/lib/story-build";
import { urlHash } from "@/lib/dedupe";
import { errorMessage } from "@/lib/error-message";
import { syncModels } from "@/lib/model-sync";
import { paperNews } from "@/lib/paper-source";
import { savePapers } from "@/lib/paper-sync";
import { syncRepos } from "@/lib/repo-sync";
import type { Database } from "@/lib/db";
import { assertTestDatabase } from "@/lib/test-database";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { makeCandidate, makeSourcePaper, makeSummary } from "@/tests/listing-fixtures";
import { fixtureSources, ratingRow, sourceModel } from "@/tests/model-fixtures";

const POST_COUNT = 23; // One more than a page of the archive (20), with room for the pager.
const DAILY_DATE = "2026-08-25";
const AI_DAILY_DATE = "2026-08-24";

const body = [
  "Browser-test fixture. Not a real article.",
  "## First section\n\nText long enough to scroll past the heading.",
  "## Second section\n\n```ts\nconst answer: number = 42;\n```",
  "## Third section\n\n- One\n- Two",
].join("\n\n");

const HOUR_MS = 3_600_000;
/** hoursAgo, publisher, weight, headline. The first three are one story. */
const REPORTS: [number, string, number, string][] = [
  [9, "Fixture Lab", 5, "Fixture Lab releases Quokka 7, an open model for robots"],
  [7, "Fixture Times", 2, "Quokka 7 from Fixture Lab brings open model to robots"],
  [3, "Fixture Wire", 2, "Fixture Lab's Quokka 7 open model for robots, explained"],
  // Enough single-source stories for a second page of 24.
  ...Array.from({ length: 27 }, (_, i): [number, string, number, string] => [
    12 + i, "Fixture Post", 2, `AI ${["maple", "cobalt", "harbor"][i % 3]}${i} experiment number${i} finishes`,
  ]),
];

/** Fixture items are dated relative to now, so replace them on every run. */
async function seedStories(db: Database) {
  const fixtures = like(items.url, "https://fixture-%.example/%");
  await db.delete(stories).where(sql`${stories.id} in (select ${items.storyId} from ${items} where ${fixtures})`);
  await db.delete(items).where(fixtures);
  const now = new Date();
  await db.insert(items).values(
    REPORTS.map(([hoursAgo, source, sourceWeight, title], index) => {
      const url = `https://${source.toLowerCase().replace(" ", "-")}.example/${index}`;
      return {
        type: "news" as const,
        title,
        url,
        urlHash: urlHash(url),
        summary: `Placeholder summary ${index}, used only by browser tests.`,
        source,
        sourceSlug: "fixture",
        sourceWeight,
        firstSeen: now,
        publishedAt: new Date(now.getTime() - hoursAgo * HOUR_MS),
      };
    }),
  );
  const built = await buildStories(db, now);
  await seedEdition(db, now);
  return built;
}

/** An explanation on the lead story, and an automatic edition that also holds unexplained ones. */
async function seedEdition(db: Database, now: Date) {
  const reports = await db.select({ id: items.id, storyId: items.storyId }).from(items).where(like(items.url, "https://fixture-%.example/%")).orderBy(asc(items.id));
  const [lead] = reports;
  const content = {
    whatHappened: "Fixture explanation: Fixture Lab says it released an open model for robots.",
    whyItMatters: "Placeholder reason, used only by browser tests to fill this space.",
    engineers: "Placeholder note for engineers, used only by browser tests.",
    leaders: "Placeholder note for leaders, used only by browser tests.",
    everyone: "Placeholder note in plain words, used only by browser tests.",
    tryThis: "Placeholder suggestion, used only by browser tests.",
    sourceIds: reports.filter((report) => report.storyId === lead.storyId).map((report) => report.id),
  };
  await db.insert(storyExplanations).values({ storyId: lead.storyId!, content, inputHash: "fixture", model: "fixture" });
  const date = now.toISOString().slice(0, 10);
  const storyIds = [...new Set(reports.map((report) => report.storyId!))].slice(0, 4);
  await db.delete(dailyEditions).where(eq(dailyEditions.date, date));
  await db.insert(dailyEditions).values({ date, storyIds });
}

/** Two syncs, so there is a price change to show. */
async function seedModels(db: Database) {
  await db.delete(models);
  const catalogue = (cost: { input: number; output: number; cache_read: number }) => ({
    openai: [sourceModel("gpt-fixture-9", "GPT Fixture 9", { cost })],
    meta: [sourceModel("muse-fixture-2", "Muse Fixture 2", { cost: { input: 1, output: 2 } })],
    google: [sourceModel("gemma-fixture-3", "Gemma Fixture 3", { open_weights: true, cost: null })],
  });
  const ratings = [ratingRow("GPT Fixture 9 (High)", "openai", 1500), ratingRow("Muse Fixture 2", "meta", 1495), ratingRow("Gemma Fixture 3", "google", 1400)];
  await syncModels(db, new Date(Date.now() - 24 * HOUR_MS), fixtureSources(catalogue({ input: 4, output: 20, cache_read: 0.4 }), ratings));
  return syncModels(db, new Date(), fixtureSources(catalogue({ input: 2, output: 10, cache_read: 0.2 }), ratings));
}

/** Listed today, so they lead "This week". The first has a summary and is also a news story. */
async function seedPapers(db: Database, now: Date) {
  const listedOn = now.toISOString().slice(0, 10);
  const fixtures = [
    makeSourcePaper("2612.00001", { title: "Fixture paper one: robots that fold cloth", votes: 90, listedOn, repoUrl: "https://github.com/acme/foldnet" }),
    makeSourcePaper("2612.00002", { title: "Fixture paper two: smaller models that plan", votes: 30, listedOn }),
    makeSourcePaper("2611.00003", { title: "Fixture paper three: listed earlier this month", votes: 60, listedOn: new Date(now.getTime() - 18 * 24 * HOUR_MS).toISOString().slice(0, 10) }),
  ];
  await db.delete(papers);
  await savePapers(db, fixtures);
  await db.update(papers).set({ summary: makeSummary(), summaryModel: "fixture", summarisedAt: now }).where(eq(papers.id, "2612.00001"));

  const url = "https://arxiv.org/abs/2612.00001";
  await db.delete(stories).where(sql`${stories.id} in (select ${items.storyId} from ${items} where ${eq(items.url, url)})`);
  await db.delete(items).where(eq(items.url, url));
  const [news] = paperNews(fixtures, now);
  await db.insert(items).values({ ...news, urlHash: urlHash(url), firstSeen: new Date(now.getTime() - 60 * HOUR_MS), rawJson: news.raw });
  await buildStories(db, now);
}

/** Two syncs a week apart, so there is growth to show. */
async function seedRepos(db: Database, now: Date) {
  await db.delete(repos);
  const recent = { createdAt: new Date(now.getTime() - 90 * 24 * HOUR_MS), pushedAt: now };
  const found = (extra: number) => async () => [
    makeCandidate(1, { ...recent, name: "acme/fixture-agents", stars: 2_000 + extra }),
    makeCandidate(2, { ...recent, name: "acme/fixture-search", description: "Fixture retrieval over your own documents.", stars: 9_000 }),
  ];
  await syncRepos(db, new Date(now.getTime() - 7 * 24 * HOUR_MS), found(0));
  await syncRepos(db, now, found(640));
}

/** Next keeps cached reads between builds; without this a rebuild shows the old rows. */
const NEXT_DATA_CACHE = ".next/cache/fetch-cache";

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

    // One brief a person approved, and one that AI wrote and published by itself.
    const brief = (date: string, reviewedBy: string | null) => ({
      date,
      status: "published" as const,
      publishedAt: new Date(`${date}T16:00:00.000Z`),
      reviewedBy,
      dailyPublished: reviewedBy
        ? parsePublishedDailyBrief(makeDailyBrief({ date }))
        : parseGeneratedDailyBrief(makeDailyBrief({ date, title: "A day in AI engineering, written by AI", myTake: "" })),
    });
    await db
      .insert(digests)
      .values([brief(DAILY_DATE, "Fixture Reviewer"), brief(AI_DAILY_DATE, null)])
      .onConflictDoUpdate({ target: digests.date, set: { reviewedBy: sql`excluded.reviewed_by`, dailyPublished: sql`excluded.daily_published` } });
    const built = await seedStories(db as unknown as Database);
    const catalogue = await seedModels(db as unknown as Database);
    await seedPapers(db as unknown as Database, new Date());
    await seedRepos(db as unknown as Database, new Date());
    console.log(`[e2e-seed] ${POST_COUNT} articles, 2 Daily Briefs, ${built.created} stories, ${catalogue.models} models, 3 papers and 2 projects ready`);
    rmSync(NEXT_DATA_CACHE, { recursive: true, force: true });
  } finally {
    await pool.end();
  }
}

export const finished = main().catch((error) => {
  console.error("[e2e-seed]", errorMessage(error));
  process.exitCode = 1;
});
