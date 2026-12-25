import type { StarPoint } from "@/db/schema";

/** Dates are ISO text so the cache keeps them intact. */
export type RepoView = {
  id: number;
  name: string;
  url: string;
  description: string;
  category: RepoCategory;
  language: string | null;
  license: string;
  stars: number;
  starHistory: StarPoint[];
  createdAt: string;
  pushedAt: string;
};

/** What a builder would use it for. The first match wins, so narrow ones come first. */
export const REPO_CATEGORIES = [
  { slug: "evaluate", label: "Test and monitor", pattern: /\b(?:evals?|evaluations?|evaluat(?:e|ing)|observability|benchmark(?:s|ing)?|tracing|guardrails?|llmops|red[- ]team(?:ing)?)\b/i },
  { slug: "learn", label: "Learn", pattern: /\b(?:awesome|courses?|tutorials?|lessons|beginners?|handbook|cookbook|roadmap|curated|from[- ]scratch)\b/i },
  { slug: "connect", label: "Connect tools", pattern: /\b(?:mcp|model[- ]context[- ]protocol|connectors?|integrations?)\b/i },
  { slug: "search", label: "Search your data", pattern: /\b(?:rag|retrieval|vector(?:[- ](?:database|search|store|db))?|embeddings?|knowledge[- ](?:base|graph)|semantic[- ]search|document[- ]parsing)\b/i },
  { slug: "code", label: "Write code", pattern: /\b(?:coding|code[- ](?:review|assistant|agent|generation)|codebase|claude[- ]code|codex|cursor|copilot|ide|developer[- ]tools)\b/i },
  { slug: "run", label: "Run models", pattern: /\b(?:inference|serving|local[- ](?:llm|ai|models?)|ollama|gguf|quantization|llama[-. ]?cpp|vllm|on[- ]device|gateway)\b/i },
  { slug: "train", label: "Train models", pattern: /\b(?:fine[- ]?tun(?:e|ing)|training|pretraining|lora|rlhf|reinforcement[- ]learning|datasets?)\b/i },
  { slug: "agents", label: "Build agents", pattern: /\b(?:agents?|agentic|multi[- ]agent|workflows?|automation|assistant)\b/i },
  { slug: "other", label: "Everything else", pattern: /(?:)/ },
] as const;
export type RepoCategory = (typeof REPO_CATEGORIES)[number]["slug"];

export const isRepoCategory = (value: unknown): value is RepoCategory => REPO_CATEGORIES.some(({ slug }) => slug === value);
export const repoCategoryLabel = (slug: RepoCategory) => REPO_CATEGORIES.find((category) => category.slug === slug)!.label;

/** The rules a project must pass. The page states them, so keep the two in step. */
export const REPO_RULES = { minStars: 500, minAgeDays: 14, maxQuietDays: 30, minDescription: 20 } as const;

/**
 * Nobody reviews these picks, so anything about breaking into, tricking or getting around
 * something stays out, along with adult and get-rich projects. This also drops some honest
 * security tools; a missing row costs less than a harmful one.
 */
const BLOCKED = new RegExp(
  "(?<![a-z])(?:" +
    [
      "nsfw", "porn\\w*", "hentai", "erotic\\w*", "nud(?:e|es|ify|ity)", "waifus?", "girlfriend", "uncensor\\w*", "abliterat\\w*", "unfiltered", "jail[- ]?break\\w*", "f[*-]?u?ck\\w*",
      "hack(?:ing|ers?|tool\\w*)", "pen[- ]?test\\w*", "penetration", "exploit\\w*", "malware", "payloads?", "offensive[- ]security", "red[- ]team\\w*", "osint", "phishing", "crack\\w*", "keygen", "reverse[- ]engineer\\w*",
      "bypass\\w*", "undetect\\w*", "anti[- ]?(?:bot|detect\\w*)", "stealth", "captchas?", "scrap(?:er|ers|ing)", "leak(?:ed|s)?", "piracy", "free[- ](?:api[- ]keys?|tokens?)", "unlimited", "downloaders?",
      "crypto(?:currency|currencies)?", "bitcoin", "solana", "usdc", "web3", "trading", "trad(?:er|ers)", "polymarket", "betting", "gambling", "airdrops?", "money", "\\$\\d{2,}k?", "deepfakes?", "face[- ]?swap\\w*",
    ].join("|") +
    ")(?![a-z])",
  "i",
);

export type RepoCandidate = {
  id: number;
  name: string;
  url: string;
  description: string | null;
  topics: string[];
  language: string | null;
  license: string | null;
  stars: number;
  createdAt: Date;
  pushedAt: Date;
};

const DAY_MS = 86_400_000;

/** A description most readers of this site can read. Emoji and a few other letters are fine. */
function mostlyLatin(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  return letters.length > 0 && letters.filter((letter) => /\p{Script=Latin}/u.test(letter)).length / letters.length > 0.9;
}

/** Also reads run-together names, so "TradingAgents" is seen as "Trading Agents". */
const isBlocked = (text: string) => BLOCKED.test(text) || BLOCKED.test(text.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2"));

export function passesRules(repo: RepoCandidate, now: Date): repo is RepoCandidate & { description: string; license: string } {
  const { name, description, topics, license } = repo;
  return (
    repo.stars >= REPO_RULES.minStars &&
    // GitHub reports a licence it does not recognise as NOASSERTION: reuse rights unknown.
    license !== null && license !== "NOASSERTION" &&
    description !== null && description.length >= REPO_RULES.minDescription && mostlyLatin(description) &&
    now.getTime() - repo.createdAt.getTime() >= REPO_RULES.minAgeDays * DAY_MS &&
    now.getTime() - repo.pushedAt.getTime() <= REPO_RULES.maxQuietDays * DAY_MS &&
    ![name.replace(/[_/]/g, " "), description, ...topics].some(isBlocked)
  );
}

/** Tags list everything a project touches, so they only decide between these two. */
const FROM_TAGS = /\b(?:agents?|agentic|ai-agents?|llm-agents?)\b/i;

/** What a project says about itself decides; its tags help only when that says nothing. */
export function categorise({ name, description, topics }: Pick<RepoCandidate, "name" | "description" | "topics">): RepoCategory {
  const pitch = `${name.split("/")[1]} ${description}`;
  const { slug } = REPO_CATEGORIES.find(({ pattern }) => pattern.test(pitch))!;
  return slug === "other" && FROM_TAGS.test(topics.join(" ")) ? "agents" : slug;
}

const HISTORY_DAYS = 35;
const GAIN_DAYS = 7;
const MIN_GAIN_DAYS = 3;

export function addStarPoint(history: readonly StarPoint[], point: StarPoint): StarPoint[] {
  const since = new Date(Date.parse(point.date) - HISTORY_DAYS * DAY_MS).toISOString().slice(0, 10);
  return [...history.filter(({ date }) => date > since && date !== point.date), point].sort((a, b) => a.date.localeCompare(b.date));
}

/** New stars over about a week of our own counts. Null until there are enough days to compare. */
export function starGain(history: readonly StarPoint[]): { stars: number; days: number } | null {
  const last = history.at(-1);
  if (!last) return null;
  const daysBefore = ({ date }: StarPoint) => Math.round((Date.parse(last.date) - Date.parse(date)) / DAY_MS);
  const from = history.filter((point) => daysBefore(point) <= GAIN_DAYS)[0];
  const days = daysBefore(from);
  return days < MIN_GAIN_DAYS ? null : { stars: last.stars - from.stars, days };
}

/** New stars a week for the project's size, so a small project can beat a famous one. */
export function momentum(repo: Pick<RepoView, "stars" | "starHistory" | "createdAt">, now: Date): number {
  const gain = starGain(repo.starHistory);
  const ageDays = Math.max(1, (now.getTime() - Date.parse(repo.createdAt)) / DAY_MS);
  const perDay = gain ? gain.stars / gain.days : repo.stars / ageDays;
  return (perDay * 7) / Math.sqrt(repo.stars);
}

export function rankRepos(all: readonly RepoView[], category: RepoCategory | null, now: Date): RepoView[] {
  return all
    .filter((repo) => category === null || repo.category === category)
    .map((repo) => ({ repo, rank: momentum(repo, now) }))
    .sort((a, b) => b.rank - a.rank || b.repo.stars - a.repo.stars || a.repo.id - b.repo.id)
    .map(({ repo }) => repo);
}
