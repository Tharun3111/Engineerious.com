import { DEFAULT_QUERY, rankModels } from "@/lib/model-choose";
import { bestRating, TASKS, type ModelView, type Rating, type Task } from "@/lib/models";

/** What a workload costs on each model, and which cheaper ones are rated as highly. Pure: it runs in the reader's browser. */

type Score = Pick<Rating, "rating" | "lower" | "upper">;
/** Only what the calculator needs, because every model goes into the page. */
export type PricedModel =
  Pick<ModelView, "slug" | "name" | "lab" | "openWeights" | "reasoning" | "contextTokens" | "outputTokens" | "priceCached" | "longPromptsCostMore"> &
  { priceInput: number; priceOutput: number; preview: boolean; scores: Partial<Record<Task, Score>> };

export type Usage = {
  /** Requests a day. */
  requests: number;
  /** Tokens in each request. */
  input: number;
  /** Tokens in each answer. */
  output: number;
  /** Per cent of the input the lab has already seen and stored. */
  cached: number;
  /** Days of use a month. */
  days: number;
};

export const FIELDS = [
  { key: "requests", label: "Requests a day", hint: "Every call to the model counts, including retries.", min: 1, max: 100_000_000 },
  { key: "input", label: "Input tokens in each request", hint: "Instructions, history and documents. 1,000 tokens is about 750 words.", min: 1, max: 10_000_000 },
  { key: "output", label: "Output tokens in each answer", hint: "Include thinking, which is charged as output.", min: 0, max: 10_000_000 },
  { key: "cached", label: "Input already cached (%)", hint: "The part that repeats between requests, if you use caching.", min: 0, max: 100 },
  { key: "days", label: "Days of use a month", hint: "About 22 for working days only.", min: 1, max: 31 },
] as const satisfies readonly { key: keyof Usage; label: string; hint: string; min: number; max: number }[];
export type Field = (typeof FIELDS)[number];

/** Made up, to start from. The page says so. */
export const EXAMPLES: readonly { label: string; task: Task; usage: Usage }[] = [
  { label: "Chat assistant", task: "overall", usage: { requests: 1_000, input: 2_000, output: 500, cached: 50, days: 30 } },
  { label: "Summaries", task: "business", usage: { requests: 200, input: 20_000, output: 800, cached: 0, days: 22 } },
  { label: "Coding agent", task: "coding", usage: { requests: 500, input: 60_000, output: 2_000, cached: 90, days: 22 } },
];

/** Reads what someone typed. Null when it is not a whole number the field allows. */
export function readAmount(text: string, { min, max }: { min: number; max: number }): number | null {
  const digits = text.replace(/[\s,]/g, "");
  const value = Number(digits);
  return /^\d+$/.test(digits) && value >= min && value <= max ? value : null;
}

/** Models on sale at a listed price, best rated first. */
export function pricedModels(all: ModelView[]): PricedModel[] {
  return rankModels(all, DEFAULT_QUERY).flatMap(({ model }) => {
    const { slug, name, lab, openWeights, reasoning, contextTokens, outputTokens, priceInput, priceOutput, priceCached, longPromptsCostMore } = model;
    if (priceInput === null || priceOutput === null) return [];
    const scores = Object.fromEntries(TASKS.flatMap((task) => {
      const best = bestRating(model, task.slug);
      return best ? [[task.slug, { rating: best.rating, lower: best.lower, upper: best.upper }]] : [];
    }));
    return [{
      slug, name, lab, openWeights, reasoning, contextTokens, outputTokens, priceInput, priceOutput, priceCached, longPromptsCostMore,
      preview: model.status === "preview", scores,
    }];
  });
}

const PER_YEAR = 12;
const MILLION = 1_000_000;

export type Cost = {
  request: number; day: number; month: number; year: number;
  /** Shares of the month, in dollars. */
  fresh: number; cached: number; output: number;
  /** Dollars a month that caching takes off. */
  saved: number;
};

export function costOf(model: Pick<PricedModel, "priceInput" | "priceOutput" | "priceCached">, usage: Usage): Cost {
  const share = usage.cached / 100;
  const cachedPrice = model.priceCached ?? model.priceInput;
  const monthly = (tokens: number, price: number) => (tokens * price * usage.requests * usage.days) / MILLION;
  const fresh = monthly(usage.input * (1 - share), model.priceInput);
  const cached = monthly(usage.input * share, cachedPrice);
  const output = monthly(usage.output, model.priceOutput);
  const month = fresh + cached + output;
  const day = month / usage.days;
  return {
    request: day / usage.requests, day, month, year: month * PER_YEAR, fresh, cached, output,
    saved: monthly(usage.input * share, model.priceInput - cachedPrice),
  };
}

/** Whether one request stays inside what the model can read and write. */
export function fits(model: Pick<PricedModel, "contextTokens" | "outputTokens">, { input, output }: Pick<Usage, "input" | "output">): boolean {
  return input + output <= model.contextTokens && (model.outputTokens === null || output <= model.outputTokens);
}

const SHOWN = 3;
/** A lower rating is only worth suggesting for a much smaller bill. */
const MUCH_CHEAPER = 1 / 4;

export type Cheaper = { model: PricedModel; score: Score; cost: Cost; /** Rated clearly lower than the chosen model. */ lower: boolean };

/**
 * Cheaper models that can do the same work: up to three whose likely rating reaches the chosen
 * model's, and the best rated one at a quarter of the cost or less. Cheapest first. An unrated
 * model gets none, because nothing shows which others are as good.
 */
export function cheaperModels(all: PricedModel[], chosen: PricedModel, usage: Usage, task: Task): Cheaper[] {
  const own = chosen.scores[task];
  if (!own) return [];
  const now = costOf(chosen, usage).month;
  const cheaper = all
    .flatMap((model): Cheaper[] => {
      const score = model.scores[task];
      return score && fits(model, usage) ? [{ model, score, cost: costOf(model, usage), lower: score.upper < own.lower }] : [];
    })
    .filter(({ cost }) => cost.month < now)
    .sort((a, b) => a.cost.month - b.cost.month || b.score.rating - a.score.rating);
  const asGood = cheaper.filter(({ lower }) => !lower).slice(0, SHOWN);
  if (asGood.some(({ cost }) => cost.month <= now * MUCH_CHEAPER)) return asGood;
  const [stepDown] = cheaper
    .filter(({ lower, cost }) => lower && cost.month <= now * MUCH_CHEAPER)
    .sort((a, b) => b.score.rating - a.score.rating);
  return cheaper.filter((option) => option === stepDown || asGood.includes(option));
}

const WHOLE_FROM = 100;
const twoDigits = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumSignificantDigits: 2, maximumSignificantDigits: 2 });
const cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** $1,250, $12.50, $0.0042. An estimate does not need cents on hundreds of dollars. */
export function formatBill(dollars: number): string {
  if (dollars === 0) return "$0";
  return (dollars >= WHOLE_FROM ? whole : dollars >= 0.995 ? cents : twoDigits).format(dollars);
}
