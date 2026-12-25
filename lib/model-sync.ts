import { sql } from "drizzle-orm";
import { z } from "zod";

import { models, type ModelRow } from "@/db/schema";
import type { Database } from "@/lib/db";
import { matchRatings, parseCatalogue, type CatalogueEntry } from "@/lib/model-data";
import { bestRating, TASKS, type ModelChange, type ModelRatings, type ModelSpec, type RatingPoint } from "@/lib/models";

const CATALOGUE_URL = "https://models.dev/api.json";
const RATINGS_URL = "https://datasets-server.huggingface.co/filter";
/**
 * The ratings server can take over ten seconds for a page, or say it is busy, after a quiet
 * spell or a new leaderboard. One lost page loses every rating, so this is patient: at worst
 * two rounds of requests take 220 seconds, inside the route's 300.
 */
const TIMEOUT_MS = 30_000;
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 10_000;
const PAGE = 100;
/** Per task. The list is about 430 entries long; this only stops a runaway total. */
const MAX_PAGES = 20;

const DAY_MS = 86_400_000;
/** Models can drop off the source for a day by mistake. */
const MISSING_DAYS = 3;
/** Labs priced in other currencies move a little with the exchange rate every day. */
const PRICE_NOISE = 0.03;
const NEW_MODEL_DAYS = 45;
const RATING_POINT_DAYS = 7;
const MAX_CHANGES = 50;
const MAX_RATING_POINTS = 52;

export type RatingData = { rows: unknown[]; publishedOn: string };
export type ModelSources = { catalogue: () => Promise<unknown>; ratings: () => Promise<RatingData> };
export type ModelSyncResult = { models: number; rated: number; changes: number; ratingsError: string | null };

async function getJson(url: string, attempts = ATTEMPTS): Promise<unknown> {
  try {
    return await getJsonOnce(url);
  } catch (error) {
    if (attempts <= 1) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return getJson(url, attempts - 1);
  }
}

async function getJsonOnce(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
  return response.json();
}

const ratingsPage = z.object({
  num_rows_total: z.number().int().positive(),
  rows: z.array(z.object({ row: z.looseObject({ leaderboard_publish_date: z.string().regex(/^\d{4}-\d{2}-\d{2}/) }) })).min(1),
});

async function fetchPage(category: string, page: number) {
  const query = new URLSearchParams({
    dataset: "lmarena-ai/leaderboard-dataset", config: "text", split: "latest",
    where: `"category"='${category}'`, offset: String(page * PAGE), length: String(PAGE),
  });
  const body = ratingsPage.parse(await getJson(`${RATINGS_URL}?${query}`));
  return { total: body.num_rows_total, rows: body.rows.map(({ row }) => row) };
}

/** The first page says how many there are. The rest load together, to bound the time taken. */
async function fetchTask(category: string) {
  const first = await fetchPage(category, 0);
  const pages = Math.min(MAX_PAGES, Math.ceil(first.total / PAGE));
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => fetchPage(category, i + 1)));
  return [first, ...rest].flatMap(({ rows }) => rows);
}

export const liveSources: ModelSources = {
  catalogue: () => getJson(CATALOGUE_URL),
  async ratings() {
    const rows = (await Promise.all(TASKS.map(({ category }) => fetchTask(category)))).flat();
    return { rows, publishedOn: rows[0].leaderboard_publish_date.slice(0, 10) };
  },
};

const day = (date: Date) => date.toISOString().slice(0, 10);
const daysBetween = (from: string, to: Date) => (to.getTime() - Date.parse(from)) / DAY_MS;

function movedBeyondNoise(from: number, to: number): boolean {
  return Math.abs(to - from) > from * PRICE_NOISE;
}

/** What a reader would want to know changed between two days. */
export function findChanges(before: ModelSpec, after: ModelSpec, date: string): ModelChange[] {
  const changes: ModelChange[] = [];
  if (before.status !== "retired" && after.status === "retired") changes.push({ date, kind: "retired" });
  if (before.priceInput !== null && before.priceOutput !== null && after.priceInput !== null && after.priceOutput !== null) {
    if (movedBeyondNoise(before.priceInput, after.priceInput) || movedBeyondNoise(before.priceOutput, after.priceOutput)) {
      changes.push({ date, kind: "price", from: [before.priceInput, before.priceOutput], to: [after.priceInput, after.priceOutput] });
    }
  }
  if (before.contextTokens !== after.contextTokens) changes.push({ date, kind: "context", from: before.contextTokens, to: after.contextTokens });
  return changes;
}

/** One point a week is enough to show a trend, and keeps the row small. */
function extendHistory(history: RatingPoint[], ratings: ModelRatings, publishedOn: string): RatingPoint[] {
  const best = bestRating({ ratings }, "overall");
  if (!best || (history[0] && daysBetween(history[0].date, new Date(publishedOn)) < RATING_POINT_DAYS)) return history;
  return [{ date: publishedOn, ...best }, ...history].slice(0, MAX_RATING_POINTS);
}

type Next = typeof models.$inferInsert & { changes: ModelChange[]; ratings: ModelRatings };

function nextRow(entry: CatalogueEntry, old: ModelRow | undefined, firstRun: boolean, now: Date): Next {
  const isLaunch = !old && !firstRun && entry.spec.releasedOn !== null && daysBetween(entry.spec.releasedOn, now) < NEW_MODEL_DAYS;
  const found: ModelChange[] = old ? findChanges(old.spec, entry.spec, day(now)) : isLaunch ? [{ date: day(now), kind: "added" }] : [];
  return {
    ...entry,
    // Keeping the last recorded price lets a slow drift add up until it counts as a change.
    spec: old && !found.some(({ kind }) => kind === "price") ? keepPrice(old.spec, entry.spec) : entry.spec,
    ratings: old?.ratings ?? {},
    ratedOn: old?.ratedOn ?? null,
    changes: [...found, ...(old?.changes ?? [])].slice(0, MAX_CHANGES),
    ratingHistory: old?.ratingHistory ?? [],
    lastSeen: now,
  };
}

function keepPrice(before: ModelSpec, after: ModelSpec): ModelSpec {
  if (before.priceInput === null || after.priceInput === null) return after;
  return { ...after, priceInput: before.priceInput, priceOutput: before.priceOutput };
}

function missingRow(old: ModelRow, now: Date): Next {
  if (old.spec.status === "retired" || now.getTime() - old.lastSeen.getTime() < MISSING_DAYS * DAY_MS) return old;
  return { ...old, spec: { ...old.spec, status: "retired" }, changes: [{ date: day(now), kind: "retired" as const }, ...old.changes].slice(0, MAX_CHANGES) };
}

/**
 * Refreshes the catalogue in one statement. Throws, changing nothing, when the catalogue
 * cannot be read or looks cut short. Ratings are separate: without them the last ones stay.
 */
export async function syncModels(db: Database, now = new Date(), sources: ModelSources = liveSources): Promise<ModelSyncResult> {
  const [catalogue, ratings] = await Promise.allSettled([sources.catalogue(), sources.ratings()]);
  if (catalogue.status === "rejected") throw catalogue.reason;
  const entries = parseCatalogue(catalogue.value);
  const existing = new Map((await db.select().from(models)).map((row) => [row.slug, row]));
  const listed = [...existing.values()].filter((row) => row.spec.status !== "retired").length;
  if (entries.length === 0 || entries.length < listed / 2) {
    throw new Error(`The model list looks incomplete: ${entries.length} models, down from ${listed}`);
  }

  const slugs = new Set(entries.map(({ slug }) => slug));
  let rows: Next[] = [
    ...entries.map((entry) => nextRow(entry, existing.get(entry.slug), existing.size === 0, now)),
    ...[...existing.values()].filter((row) => !slugs.has(row.slug)).map((row) => missingRow(row, now)),
  ];

  let ratingsError = ratings.status === "rejected" ? String(ratings.reason) : null;
  if (ratings.status === "fulfilled") {
    const { rows: ratingRows, publishedOn } = ratings.value;
    const matched = matchRatings(rows, ratingRows);
    if (matched.size === 0) ratingsError = "No rating matched a model";
    else {
      rows = rows.map((row) => {
        const found = matched.get(row.slug);
        if (!found) return { ...row, ratings: {}, ratedOn: null };
        return { ...row, ratings: found, ratedOn: publishedOn, ratingHistory: extendHistory(row.ratingHistory!, found, publishedOn) };
      });
    }
  }

  await db.insert(models).values(rows).onConflictDoUpdate({
    target: models.slug,
    set: {
      lab: sql`excluded.lab`, spec: sql`excluded.spec`, ratings: sql`excluded.ratings`, ratedOn: sql`excluded.rated_on`,
      changes: sql`excluded.changes`, ratingHistory: sql`excluded.rating_history`, lastSeen: sql`excluded.last_seen`,
    },
  });
  return {
    models: entries.length,
    rated: rows.filter((row) => row.ratings.overall).length,
    changes: rows.reduce((total, row) => total + row.changes.length - (existing.get(row.slug)?.changes.length ?? 0), 0),
    ratingsError,
  };
}
