import { models } from "@/db/schema";
import { errorMessage } from "@/lib/error-message";
import { cachedRead } from "@/lib/data-cache";
import { getDb, shouldFailOnDatabaseError } from "@/lib/db";
import type { ModelChange, ModelView } from "@/lib/models";

export const MODEL_CACHE_TAG = "models";

export type ModelList = { models: ModelView[]; error: string | null };
export type ModelNews = { model: ModelView; change: ModelChange };

async function readModels(): Promise<ModelView[]> {
  const rows = await getDb().select().from(models).orderBy(models.slug);
  return rows.map(({ slug, lab, spec, ratings, ratedOn, changes, ratingHistory }) => ({
    ...spec,
    // Rows saved before cached prices were collected have none until the next daily update.
    priceCached: spec.priceCached ?? null,
    slug, lab, ratings, ratedOn, changes, ratingHistory,
  }));
}

/**
 * Every model, in one cache entry that all the model pages share. Returns an error rather
 * than throwing, so "nothing yet" and "database down" look different. Pages saved at build
 * time pass `keepLastGood`: throwing there makes Next keep the last good page.
 */
export async function getModels({ keepLastGood = false } = {}): Promise<ModelList> {
  try {
    return { models: await cachedRead(["models", "index", "cached-price"], MODEL_CACHE_TAG, readModels), error: null };
  } catch (error) {
    if (keepLastGood && shouldFailOnDatabaseError()) throw error;
    const message = errorMessage(error);
    console.error("[model-queries]", message);
    return { models: [], error: message };
  }
}

export async function getModel(slug: string): Promise<{ model: ModelView | null; models: ModelView[]; error: string | null }> {
  const { models: all, error } = await getModels();
  return { model: all.find((model) => model.slug === slug) ?? null, models: all, error };
}

/** Newest first, across every model. */
export function recentChanges(all: ModelView[], limit: number): ModelNews[] {
  return all
    .flatMap((model) => model.changes.map((change) => ({ model, change })))
    .sort((a, b) => b.change.date.localeCompare(a.change.date) || a.model.name.localeCompare(b.model.name))
    .slice(0, limit);
}

/** Search engines get pages that hold more than a name: a rating or a price, on a model still sold. */
export function isIndexableModel(model: ModelView): boolean {
  return model.status !== "retired" && (Boolean(model.ratings.overall) || model.priceInput !== null);
}
