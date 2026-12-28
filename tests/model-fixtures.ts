import type { ModelSources } from "@/lib/model-sync";
import type { ModelView, Rating } from "@/lib/models";

/** One entry as models.dev writes it. */
export function sourceModel(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    id, name, description: `Placeholder description of ${name}.`, release_date: "2026-01-02", open_weights: false, reasoning: true, tool_call: true,
    modalities: { input: ["text", "image"], output: ["text"] }, limit: { context: 200_000, output: 8_000 }, cost: { input: 2, output: 10 }, ...overrides,
  };
}

export function catalogueOf(models: Record<string, ReturnType<typeof sourceModel>[]>) {
  return Object.fromEntries(Object.entries(models).map(([provider, list]) => [provider, { models: Object.fromEntries(list.map((model) => [model.id, model])) }]));
}

/** One row as the Arena dataset writes it. */
export function ratingRow(name: string, organization: string, rating: number, overrides: Record<string, unknown> = {}) {
  return {
    model_name: name, organization, rating: rating + 0.4, rating_lower: rating - 5.2, rating_upper: rating + 5.3, vote_count: 1_200,
    category: "overall", leaderboard_publish_date: "2026-12-23", ...overrides,
  };
}

export function fixtureSources(models: Record<string, ReturnType<typeof sourceModel>[]>, rows: unknown[], publishedOn = "2026-12-23"): ModelSources {
  return { catalogue: async () => catalogueOf(models), ratings: async () => ({ rows, publishedOn }) };
}

export const rating = (value: number, overrides: Partial<Rating> = {}): Rating => ({
  rating: value, lower: value - 5, upper: value + 5, votes: 1_200, setting: null, ...overrides,
});

export function makeModel(slug: string, overrides: Partial<ModelView> = {}): ModelView {
  return {
    slug, lab: "openai", name: slug, description: null, releasedOn: "2026-01-02", status: "current", openWeights: false, contextTokens: 200_000,
    outputTokens: 8_000, inputs: ["text"], reasoning: true, tools: true, priceInput: 2, priceOutput: 10, priceCached: null, longPromptsCostMore: false,
    ratings: {}, ratedOn: null, changes: [], ratingHistory: [], ...overrides,
  };
}
