import { bestRating, costPerThousand, isTask, LABS, type ModelView, type Rating, type Task } from "@/lib/models";

/** Picks models for a need. Pure, and every reason it gives can be checked on the page. */

export const BUDGETS = [
  { slug: "any", label: "Any price", max: Infinity },
  { slug: "mid", label: "Under $10 per 1,000 questions", max: 10 },
  { slug: "low", label: "Under $1 per 1,000 questions", max: 1 },
] as const;
export type Budget = (typeof BUDGETS)[number]["slug"];

export type ModelQuery = { task: Task; budget: Budget; open: boolean; lab: string | null; retired: boolean; all: boolean };
export type Ranked = { model: ModelView; rating: Rating | null; cost: number | null; /** Its error range overlaps the leader's. */ tied: boolean };
export type Rated = Ranked & { rating: Rating };
export type Pick = { title: string; reason: string; entry: Rated };
export type SearchValues = Record<string, string | string[] | undefined>;

export const DEFAULT_QUERY: ModelQuery = { task: "overall", budget: "any", open: false, lab: null, retired: false, all: false };

export function readQuery(params: SearchValues): ModelQuery {
  return {
    task: isTask(params.task) ? params.task : "overall",
    budget: BUDGETS.find(({ slug }) => slug === params.budget)?.slug ?? "any",
    open: params.open === "1",
    lab: LABS.find(({ slug }) => slug === params.lab)?.slug ?? null,
    retired: params.retired === "1",
    all: params.all === "1",
  };
}

/** Whether an address spells out choices that are the same as not choosing. */
export const isUntidy = ({ task, budget, open, lab }: SearchValues): boolean =>
  task === DEFAULT_QUERY.task || budget === DEFAULT_QUERY.budget || [task, budget, open, lab].includes("");

export function modelsHref(query: ModelQuery): string {
  const params = new URLSearchParams();
  if (query.task !== "overall") params.set("task", query.task);
  if (query.budget !== "any") params.set("budget", query.budget);
  if (query.open) params.set("open", "1");
  if (query.lab) params.set("lab", query.lab);
  if (query.retired) params.set("retired", "1");
  if (query.all) params.set("all", "1");
  return params.size > 0 ? `/models?${params}` : "/models";
}

/** Rated models best first, then unrated ones newest first. */
export function rankModels(all: ModelView[], query: ModelQuery): Ranked[] {
  const max = BUDGETS.find(({ slug }) => slug === query.budget)!.max;
  const ranked = all
    .filter((model) => query.retired || model.status !== "retired")
    .filter((model) => !query.open || model.openWeights)
    .filter((model) => !query.lab || model.lab === query.lab)
    .map((model) => ({ model, rating: bestRating(model, query.task), cost: costPerThousand(model) }))
    // A model with no listed price cannot be shown to fit a budget.
    .filter(({ cost }) => max === Infinity || (cost !== null && cost < max))
    .sort((a, b) =>
      (b.rating?.rating ?? 0) - (a.rating?.rating ?? 0) ||
      (b.model.releasedOn ?? "").localeCompare(a.model.releasedOn ?? "") ||
      a.model.slug.localeCompare(b.model.slug));
  const leader = ranked[0]?.rating;
  return ranked.map((entry) => ({ ...entry, tied: Boolean(leader && entry.rating && entry.rating.upper >= leader.lower) }));
}

const isRated = (entry: Ranked | undefined): entry is Rated => Boolean(entry?.rating);

/** Up to three suggestions: the best rated, the cheapest that voters rate about as highly, and an open one. */
export function pickModels(ranked: Ranked[]): Pick[] {
  const [top] = ranked;
  if (!isRated(top)) return [];
  const picks: Pick[] = [{ title: "Highest rated", reason: "People voting on answers side by side rate it highest.", entry: top }];

  const rated = ranked.filter(isRated);
  const cheapest = rated
    .filter((entry): entry is Rated & { cost: number } => entry.tied && entry.cost !== null)
    .reduce<(Rated & { cost: number }) | null>((best, entry) => (best && best.cost <= entry.cost ? best : entry), null);
  if (cheapest && cheapest !== top && (top.cost === null || cheapest.cost < top.cost)) {
    picks.push({ title: "Same league, lower price", reason: "Its rating is too close to the highest to call, and it costs less.", entry: cheapest });
  }

  const open = rated.find((entry) => entry.model.openWeights);
  if (open && !picks.some(({ entry }) => entry === open)) {
    picks.push({ title: "Best open model", reason: "You can download it and run it on your own machines.", entry: open });
  }
  return picks;
}

export const MAX_COMPARED = 4;

/** The models named in ?m=a&m=b, in that order, once each. */
export function readCompared(value: string | string[] | undefined, all: ModelView[]): { chosen: ModelView[]; dropped: boolean } {
  const slugs = [...new Set([value ?? []].flat())];
  const found = slugs.flatMap((slug) => all.find((model) => model.slug === slug) ?? []);
  return { chosen: found.slice(0, MAX_COMPARED), dropped: found.length > MAX_COMPARED };
}

/** `task` is what the reader said they need a model for, when they said. */
export function compareHref(slugs: string[], task: Task = DEFAULT_QUERY.task): string {
  return `/models/compare?${new URLSearchParams([...(task === DEFAULT_QUERY.task ? [] : [["task", task]]), ...slugs.map((slug) => ["m", slug])])}`;
}

/** Other labs' current models with the closest ratings. */
export function closestRivals(model: ModelView, all: ModelView[], limit: number): ModelView[] {
  const own = bestRating(model, "overall")?.rating;
  if (!own) return [];
  const gap = (other: ModelView) => Math.abs(bestRating(other, "overall")!.rating - own);
  return all
    .filter((other) => other.lab !== model.lab && other.status !== "retired" && bestRating(other, "overall"))
    .sort((a, b) => gap(a) - gap(b) || a.slug.localeCompare(b.slug))
    .slice(0, limit);
}
