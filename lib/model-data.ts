import { z } from "zod";

import { LABS, TASKS, type Lab, type ModelRatings, type ModelSpec, type Rating, type Task } from "@/lib/models";

/** Turns the two outside datasets into our own shapes. Pure: no network, no database. */

const price = z.number().min(0).max(10_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const sourceModel = z.object({
  id: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2_000).nullish(),
  type: z.string().nullish(),
  status: z.string().nullish(),
  release_date: z.string().nullish(),
  canonical_model_id: z.string().nullish(),
  open_weights: z.boolean().nullish(),
  reasoning: z.boolean().nullish(),
  tool_call: z.boolean().nullish(),
  modalities: z.object({ input: z.array(z.string()), output: z.array(z.string()) }),
  limit: z.object({ context: z.number().int().positive(), output: z.number().int().nonnegative().nullish() }),
  cost: z.object({ input: price, output: price, cache_read: price.nullish().catch(null), tiers: z.array(z.unknown()).nullish() }).nullish().catch(null),
});
type SourceModel = z.infer<typeof sourceModel>;

const sourceCatalogue = z.record(z.string(), z.object({ models: z.record(z.string(), z.unknown()) }).catch({ models: {} }));

/** Moving aliases, and models built for one narrow job, are not choices to compare. */
const NOT_GENERAL = /latest|healthcare|legal|customtools|translate|-mt-|ocr|character|deep-research|embed|tts|asr|audio|-live|guard/;

export type CatalogueEntry = { slug: string; lab: string; spec: ModelSpec };

/** "Claude Opus 5.6", "claude-opus-5-6" and "Claude-Opus-5.6" are all "claude-opus-5-6". */
function words(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function toSlug(id: string): string {
  return id.toLowerCase().replace(/^.*\//, "").replace(/^amazon\./, "").replace(/-v\d+:\d+$/, "").replace(/[^a-z0-9.]+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
}

/** The lab's permanent name for the model. Some API ids move to a new model without notice. */
function canonicalSlug(model: SourceModel, lab: Lab): string {
  const [owner, id] = (model.canonical_model_id ?? "").split("/");
  return owner === lab.canonical && id ? toSlug(id) : toSlug(model.id);
}

function toSpec(model: SourceModel): ModelSpec {
  // A zero price means a free trial or weights only, not that using the model costs nothing.
  const paid = model.cost && model.cost.input + model.cost.output > 0 ? model.cost : null;
  return {
    name: model.name,
    description: model.description || null,
    releasedOn: day.safeParse(model.release_date).data ?? null,
    status: model.status === "deprecated" ? "retired" : model.status ? "preview" : "current",
    openWeights: model.open_weights ?? false,
    contextTokens: model.limit.context,
    outputTokens: model.limit.output || null,
    inputs: model.modalities.input,
    reasoning: model.reasoning ?? false,
    tools: model.tool_call ?? false,
    priceInput: paid?.input ?? null,
    priceOutput: paid?.output ?? null,
    priceCached: paid?.cache_read ?? null,
    longPromptsCostMore: Boolean(paid?.tiers?.length),
  };
}

function isGeneralTextModel(model: SourceModel, lab: Lab): boolean {
  const id = model.id.toLowerCase();
  const { input, output } = model.modalities;
  return lab.own.test(id) && !NOT_GENERAL.test(id) && !/latest/i.test(model.name) && !model.type && input.includes("text") && output.includes("text");
}

/** Each lab's own general text models, once each. A malformed entry is skipped, not fatal. */
export function parseCatalogue(raw: unknown): CatalogueEntry[] {
  const catalogue = sourceCatalogue.parse(raw);
  return LABS.flatMap((lab) => {
    const models = Object.values(catalogue[lab.provider]?.models ?? {})
      .flatMap((entry) => sourceModel.safeParse(entry).data ?? [])
      .filter((model) => isGeneralTextModel(model, lab))
      .map((model) => ({ model, id: toSlug(model.id), slug: canonicalSlug(model, lab) }))
      // The real entry before any alias of it, then a fixed order, so the same one wins every day.
      .sort((a, b) => Number(a.id !== a.slug) - Number(b.id !== b.slug) || a.id.localeCompare(b.id));
    const seen = new Set<string>();
    return models.flatMap(({ model, slug }): CatalogueEntry[] => {
      const name = `name ${words(model.name)}`;
      if (!slug || seen.has(slug) || seen.has(name)) return [];
      seen.add(slug).add(name);
      return [{ slug, lab: lab.slug, spec: toSpec(model) }];
    });
  });
}

const ratingRow = z
  .object({
    model_name: z.string().min(1),
    organization: z.string(),
    rating: z.number().positive(),
    rating_lower: z.number().positive(),
    rating_upper: z.number().positive(),
    vote_count: z.number().positive(),
    category: z.string(),
  })
  .refine((row) => row.rating_lower <= row.rating && row.rating <= row.rating_upper);

/** "Claude Opus 4.5 (High, 32K)" is Claude Opus 4.5, run at "High, 32K". */
function splitSetting(name: string): { base: string; setting: string | null } {
  const match = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  if (!match) return { base: name, setting: null };
  return { base: match[1], setting: match[2].split(",").map(describeSetting).filter(Boolean).join(", ") || null };
}

function describeSetting(part: string): string {
  const value = part.trim();
  if (/^[\d-]+$/.test(value)) return `version ${value}`;
  if (/^xhigh$/i.test(value)) return "Extra high";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Compared whole, never by similarity: a wrong rating is worse than none. */
function matchKey(name: string, lab: Lab): string {
  const key = words(name);
  return key.startsWith(`${lab.arena}-`) ? key.slice(lab.arena.length + 1) : key;
}

/** Ratings by model slug. Models that Arena does not list by the same name are absent. */
export function matchRatings(entries: Pick<CatalogueEntry, "slug" | "lab" | "spec">[], rows: unknown[]): Map<string, ModelRatings> {
  const bySlug = new Map<string, string>();
  for (const entry of entries) {
    const lab = LABS.find(({ slug }) => slug === entry.lab)!;
    // "Gemma 4 31B IT" is the chat version, which is the one people vote on.
    for (const name of [entry.slug, entry.spec.name.replace(/ it$/i, "")]) bySlug.set(`${lab.arena} ${matchKey(name, lab)}`, entry.slug);
  }
  const matched = new Map<string, ModelRatings>();
  for (const raw of rows) {
    const row = ratingRow.safeParse(raw).data;
    const task = TASKS.find(({ category }) => category === row?.category)?.slug;
    const lab = LABS.find(({ arena }) => arena === row?.organization);
    if (!row || !task || !lab) continue;
    const { base, setting } = splitSetting(row.model_name);
    const slug = bySlug.get(`${lab.arena} ${matchKey(base, lab)}`);
    if (!slug) continue;
    const ratings = matched.get(slug) ?? {};
    matched.set(slug, { ...ratings, [task]: addRating(ratings[task], {
      rating: Math.round(row.rating), lower: Math.round(row.rating_lower), upper: Math.round(row.rating_upper), votes: Math.round(row.vote_count), setting,
    }) } satisfies Partial<Record<Task, Rating[]>>);
  }
  return matched;
}

/** Arena sometimes lists one model twice under one name. The entry with more votes is the surer one. */
function addRating(existing: Rating[] = [], next: Rating): Rating[] {
  const same = existing.find(({ setting }) => setting === next.setting);
  if (same && same.votes >= next.votes) return existing;
  return [...existing.filter((entry) => entry !== same), next].sort((a, b) => b.rating - a.rating);
}
