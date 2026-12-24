/** Topics a reader can filter news by. Order here is the order of the filter. */
export const STORY_TOPICS = [
  { slug: "models", label: "Models" },
  { slug: "agents", label: "Agents" },
  { slug: "tools", label: "Developer tools" },
  { slug: "research", label: "Research" },
  { slug: "business", label: "Business" },
  { slug: "policy", label: "Policy and law" },
  { slug: "security", label: "Safety and security" },
  { slug: "hardware", label: "Chips and hardware" },
] as const;

export type StoryTopic = (typeof STORY_TOPICS)[number]["slug"];

const PATTERNS: Record<StoryTopic, RegExp> = {
  models:
    /\b(?:(?:gpt|claude|gemini|gemma|llama|qwen|glm|kimi|grok|mistral|deepseek|nano banana|sonnet|opus|lyria|sora)[ -]?v?\d[\w.]*|(?:open|frontier|language|reasoning|foundation|image|video|speech)[- ](?:weights? )?models?|new (?:\w+ )?models?|open[- ]weights?|weights released|(?:releases?|launches|introduc(?:es|ing)) (?:gemini|gpt|claude|llama)|llms?)\b/i,
  agents: /\b(?:agents?|agentic|mcp|model context protocol|computer use|autonomous)\b/i,
  tools:
    /\b(?:codex|copilot|cursor|devin|claude code|sdk|api|cli|ide|frameworks?|librar(?:y|ies)|developers?|coding|open[- ]source|github|pytorch|vllm|llama\.cpp)\b/i,
  research:
    /\b(?:research(?:ers)?|papers?|stud(?:y|ies)|benchmarks?|scien(?:ce|tists?)|proofs?|discover(?:y|ies)|evaluat(?:e|ing|ion))\b/i,
  business:
    /\b(?:acqui(?:re|res|red|sition)|funding|raises?|raised|valuation|ipo|revenue|billion|million|layoffs?|ceo|startups?|investors?|credit rating|stock market|market share|partnership|jobs|workers|employees|spending)\b/i,
  policy:
    /\b(?:laws?|legal|lawsuits?|sues?|sued|court|judges?|judiciary|regulat(?:e|es|ion|ions|or|ors)|congress|senate|federal|government|eu|copyright|bans?|banned|policy|antitrust|compliance)\b/i,
  security:
    /\b(?:safety|security|cyber\w*|attack(?:s|ed|ers?)?|hack\w*|vulnerabilit(?:y|ies)|malicious|prompt injection|jailbreak\w*|deepfakes?|oversight|alignment|misus(?:e|ed)|exploits?)\b/i,
  hardware: /\b(?:chips?|gpus?|tpus?|nvidia|amd|semiconductors?|data cent(?:er|re)s?|inference hardware|wafers?|energy use)\b/i,
};

const MAX_TOPICS = 3;

export function isStoryTopic(value: unknown): value is StoryTopic {
  return STORY_TOPICS.some((topic) => topic.slug === value);
}

export function storyTopicLabel(slug: string): string | null {
  return STORY_TOPICS.find((topic) => topic.slug === slug)?.label ?? null;
}

/** Topics named in at least one headline. Excerpts are ignored: they mention everything. */
export function classifyTopics(headlines: readonly string[]): StoryTopic[] {
  return STORY_TOPICS.map((topic) => ({
    slug: topic.slug,
    hits: headlines.filter((headline) => PATTERNS[topic.slug].test(headline)).length,
  }))
    .filter((topic) => topic.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, MAX_TOPICS)
    .map((topic) => topic.slug);
}
