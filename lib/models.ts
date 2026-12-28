/** The model catalogue: which labs and tasks it covers, and how its numbers are shown. */

export type Lab = {
  slug: string;
  name: string;
  /** Key in models.dev. Always the lab's own API, so a price is the price the lab charges. */
  provider: string;
  /** Matches the lab's own model ids: several labs also resell other labs' models. */
  own: RegExp;
  /** Lab part of models.dev's canonical ids. */
  canonical: string;
  /** Organisation name in the Arena dataset. */
  arena: string;
};

const lab = (slug: string, name: string, own: RegExp, other: Partial<Lab> = {}): Lab => ({
  slug, name, own, provider: slug, canonical: slug, arena: slug, ...other,
});

export const LABS: readonly Lab[] = [
  lab("alibaba", "Alibaba", /^qw/),
  lab("amazon", "Amazon", /^amazon\.nova/, { provider: "amazon-bedrock" }),
  lab("anthropic", "Anthropic", /^claude/),
  lab("cohere", "Cohere", /^(command|north|c4ai|tiny-aya)/),
  lab("deepseek", "DeepSeek", /^deepseek/),
  lab("google", "Google", /^gem(ini|ma)/),
  lab("inception", "Inception", /^mercury/, { arena: "inception-ai" }),
  lab("meta", "Meta", /^(muse|llama)/),
  lab("minimax", "MiniMax", /^minimax/),
  lab("mistral", "Mistral", /^(mistral|magistral|ministral|codestral|devstral|pixtral|open-mi)/),
  lab("moonshot", "Moonshot AI", /^kimi/, { provider: "moonshotai", canonical: "moonshotai" }),
  lab("nvidia", "NVIDIA", /^nvidia\/.*nemotron/),
  lab("openai", "OpenAI", /^(gpt|o\d|chatgpt)/),
  lab("perplexity", "Perplexity", /^sonar/),
  lab("stepfun", "StepFun", /^step-/),
  lab("xai", "xAI", /^grok/),
  lab("xiaomi", "Xiaomi", /^mimo/),
  lab("zai", "Z.ai", /^glm/, { canonical: "zhipuai" }),
];

export function labName(slug: string): string {
  return LABS.find((entry) => entry.slug === slug)?.name ?? slug;
}

/** What a reader might want a model for, and the Arena category that measures it. */
export const TASKS = [
  { slug: "overall", label: "Everyday questions", category: "overall" },
  { slug: "coding", label: "Coding", category: "coding" },
  { slug: "writing", label: "Creative writing", category: "creative_writing" },
  { slug: "maths", label: "Maths", category: "math" },
  { slug: "expert", label: "Expert-level questions", category: "expert" },
  { slug: "business", label: "Business and finance", category: "industry_business_and_management_and_financial_operations" },
] as const;

export type Task = (typeof TASKS)[number]["slug"];

export function isTask(value: unknown): value is Task {
  return TASKS.some((task) => task.slug === value);
}

export function taskLabel(task: Task): string {
  return TASKS.find((entry) => entry.slug === task)!.label;
}

/** `setting` is how the model was run for the vote, such as "High". Null when Arena names none. */
export type Rating = { rating: number; lower: number; upper: number; votes: number; setting: string | null };
/** Best first. A model has one entry per setting that people voted on. */
export type ModelRatings = Partial<Record<Task, Rating[]>>;

export type ModelStatus = "current" | "preview" | "retired";
export type ModelSpec = {
  name: string;
  description: string | null;
  releasedOn: string | null;
  status: ModelStatus;
  openWeights: boolean;
  contextTokens: number;
  outputTokens: number | null;
  inputs: string[];
  reasoning: boolean;
  tools: boolean;
  /** Dollars per million tokens. Both null when the lab lists no paid price. */
  priceInput: number | null;
  priceOutput: number | null;
  /** Dollars per million input tokens the lab has already seen and stored. Null when it lists none. */
  priceCached: number | null;
  /** True when long prompts are charged at a higher rate than the one shown. */
  longPromptsCostMore: boolean;
};

export type ModelChange = { date: string } & (
  | { kind: "added" | "retired" }
  | { kind: "price"; from: [number, number]; to: [number, number] }
  | { kind: "context"; from: number; to: number }
);
export type RatingPoint = { date: string } & Rating;

export type ModelView = ModelSpec & {
  slug: string;
  lab: string;
  ratings: ModelRatings;
  ratedOn: string | null;
  changes: ModelChange[];
  ratingHistory: RatingPoint[];
};

/** The best result among the settings people voted on, which each view names. */
export function bestRating(model: Pick<ModelView, "ratings">, task: Task): Rating | null {
  return model.ratings[task]?.[0] ?? null;
}

/** Dollars for 1,000 questions of about 750 words, each answered in about 375. */
export function costPerThousand(model: Pick<ModelSpec, "priceInput" | "priceOutput">): number | null {
  if (model.priceInput === null || model.priceOutput === null) return null;
  return model.priceInput + model.priceOutput / 2;
}

/** $4, $12.50, $0.435, $0.035. Small prices keep more digits, because there they matter. */
export function formatPrice(dollars: number): string {
  const digits = dollars >= 1 ? 2 : dollars >= 0.1 ? 3 : 4;
  const [whole, cents = ""] = String(Number(dollars.toFixed(digits))).split(".");
  return cents ? `$${whole}.${cents.padEnd(2, "0")}` : `$${whole}`;
}

/** 1M, 1.05M, 200K, 512 */
export function formatTokens(tokens: number): string {
  if (tokens >= 999_500) return `${Number((tokens / 1_000_000).toFixed(2))}M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K`;
  return String(tokens);
}
