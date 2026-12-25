/**
 * Decides which ingested news items are about AI. Even AI-tagged press feeds carry
 * unrelated posts, so only a lab's own feed is trusted without checking the words.
 */

/** Feeds where every post is about the publisher's own AI work. */
const TRUSTED_SOURCES = new Set(["openai-news", "deepmind", "hf-blog", "google-ai-blog", "meta-engineering", "hf-papers"]);

/** The daily firehose of papers. The few that readers vote up arrive as "hf-papers" instead. */
const PAPER_SOURCES = /^arxiv-/;

const STRONG = new RegExp(
  "\\b(?:" +
    [
      "ai", "a\\.i(?!\\.\\w)", "agi", "artificial intelligence", "machine learning", "deep learning", "neural net(?:work)?s?",
      "llms?", "(?:large |small |vision[- ])?language models?", "foundation models?", "diffusion models?", "transformers?",
      "generative", "genai", "chatbots?", "chatgpt", "gpt(?:-?\\d[\\w.]*)?", "openai", "anthropic", "claude", "gemini", "gemma",
      "deepmind", "deepseek", "mistral(?: ai)?", "llama(?:[ -]?\\d[\\w.]*)?", "llama\\.cpp", "qwen[\\w.]*", "grok", "xai", "copilot",
      "hugging face", "perplexity", "midjourney", "stable diffusion", "sora", "codex", "cursor", "nvidia", "cuda",
      "rag", "retrieval[- ]augmented", "embeddings?", "vector (?:search|database|store)s?", "fine[- ]?tun(?:e|ed|ing)",
      "prompt (?:injection|engineering)", "model context protocol", "mcp", "agentic", "coding agents?", "deepfakes?",
      "reinforcement learning", "rlhf", "inference", "tokenizers?", "vllm", "pytorch", "world models?", "humanoids?",
      "kimi", "glm-?\\d[\\w.]*", "open(?:[- ]weights?)? models?", "frontier models?", "mixture of experts", "speech-to-speech",
      "text-to-(?:image|video|speech)", "vibe[- ]?cod(?:e|ed|er|ers|ing|able)", "agent skills", "post-training", "pretraining",
    ].join("|") +
    ")\\b",
  "i",
);

/** Words that mean AI only next to another hint; alone they are too common. */
const WEAK = /\b(?:agents?|models?|robots?|robotics|autonomous|chips?|gpus?|data cent(?:er|re)s?|benchmarks?|prompts?|reasoning|training)\b/gi;

export type RelevanceInput = { title: string; summary: string | null; sourceSlug: string };

export function isAiStory({ title, summary, sourceSlug }: RelevanceInput): boolean {
  if (PAPER_SOURCES.test(sourceSlug)) return false;
  if (sourceSlug === "github-releases") return title.endsWith(" released");
  if (TRUSTED_SOURCES.has(sourceSlug)) return true;
  if (STRONG.test(title)) return true;
  // A passing mention in the excerpt is not enough; the headline must hint at it too.
  const hints = new Set((title.match(WEAK) ?? []).map((word) => word.toLowerCase()));
  return hints.size >= 2 || (hints.size === 1 && STRONG.test(summary ?? ""));
}
