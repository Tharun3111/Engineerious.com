/**
 * Groups coverage of the same event. Pure functions: no database, no clock, no model
 * call, so every grouping decision is reproducible in a test.
 *
 * Two headlines belong together when they share enough *rare* words. Rarity is
 * measured against the current batch, so "OpenAI" (in every third headline) counts
 * for little and "Sora" counts for a lot.
 */

export const STORY_WINDOW_HOURS = 72;
const HOUR_MS = 3_600_000;
/** Tuned on 356 live items (2026-12-24): true pairs scored 0.36 and up, false ones 0.33 and down. */
const MATCH_THRESHOLD = 0.35;
const MIN_SHARED_TERMS = 2;
const SUMMARY_WEIGHT = 0.35;
const SUMMARY_CHARS = 200;

const STOPWORDS = new Set(
  ("a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it " +
    "its just may more most new no not now of off on one or our out over s she so some than that the their them then " +
    "there these they this to today two up us use used uses using via was we were what when where which who why will " +
    "with would you your about after all also amid any back before being best get gets give goes going got here inside " +
    "latest like make makes making need next only other say says said see still take takes tell tells through under " +
    "while without way ways week year years show hn ask ai a.i artificial intelligence report reports first announces " +
    "announced announcing launches launched launch releases released release introduces introducing introduced unveils").split(" "),
);

export type StoryText = { title: string; summary: string | null };
export type StoryCandidate = StoryText & { publishedAt: Date };

/** "Show HN: Foo" and "Foo | The Verge" both describe Foo. */
export function cleanHeadline(title: string): string {
  return title
    .replace(/^\s*(?:show|ask|launch|tell)\s+hn\s*[:–—-]\s*/i, "")
    .replace(/\s*\[(?:pdf|video|audio)\]\s*$/i, "")
    .replace(/\s+[|]\s+[^|]{2,40}$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stem(word: string): string {
  if (/\d/.test(word) || word.length < 5) return word;
  return word.replace(/(?:'s|’s)$/, "").replace(/ies$/, "y").replace(/(?:ing|ed|es|s)$/, "");
}

/** "1,000" and "1000" are the same number. */
const joinThousands = (text: string) => text.replace(/(\d),(?=\d{3}(?!\d))/g, "$1");

export function terms(text: string): string[] {
  const words = joinThousands(text)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    // Keep version numbers whole: "gpt-5.6" is one name, not three tokens.
    .match(/[\p{L}\p{N}]+(?:[.'’-][\p{L}\p{N}]+)*/gu);
  const out = new Set<string>();
  for (const word of words ?? []) {
    const plain = word.replace(/['’]s$/, "");
    if (STOPWORDS.has(plain)) continue;
    const stemmed = stem(plain);
    if (stemmed.length > 1) out.add(stemmed);
  }
  return [...out];
}

/** A name and its number, unless the number is an amount ("raises 5 billion"). */
const VERSION = /([a-z]{2,})[\s-]?v?(\d+(?:\.\d+)*)\b(?!(?:\.\d+)*\s*(?:%|percent|[mbt]r?illion|[mb]n\b))/g;
const MONTH = /^(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)(?:uary|ruary|ch|il|ust|ember|ober)?$/;

/** "GPT-5.6" → { gpt: 5.6 }. Same product, different version means a different story. */
function versions(title: string): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const [, name, version] of joinThousands(title.toLowerCase()).matchAll(VERSION)) {
    // "in 2026" and "December 24" are not product names.
    if (STOPWORDS.has(name) || MONTH.test(name)) continue;
    found.set(name, (found.get(name) ?? new Set()).add(version));
  }
  return found;
}

function versionsConflict(a: string, b: string): boolean {
  const right = versions(b);
  for (const [name, left] of versions(a)) {
    const other = right.get(name);
    if (other && ![...left].some((version) => other.has(version))) return true;
  }
  return false;
}

type Vector = { title: Set<string>; weights: Map<string, number>; norm: number };

export type Corpus = { vector: (text: StoryText) => Vector };

export function buildCorpus(texts: readonly StoryText[]): Corpus {
  const counts = new Map<string, number>();
  for (const text of texts) {
    for (const term of terms(text.title)) counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  const idf = (term: string) => Math.log(1 + texts.length / (1 + (counts.get(term) ?? 0)));
  const cache = new Map<StoryText, Vector>();
  return {
    vector(text) {
      const vector = cache.get(text) ?? vectorize(text, idf);
      cache.set(text, vector);
      return vector;
    },
  };
}

function vectorize(text: StoryText, idf: (term: string) => number): Vector {
  const headline = cleanHeadline(text.title);
  const title = new Set(terms(headline));
  const weights = new Map<string, number>();
  for (const term of terms((text.summary ?? "").slice(0, SUMMARY_CHARS))) {
    weights.set(term, SUMMARY_WEIGHT * idf(term));
  }
  for (const term of title) weights.set(term, idf(term));
  const norm = Math.sqrt([...weights.values()].reduce((sum, value) => sum + value * value, 0));
  return { title, weights, norm };
}

/** Callers compare only vectors that share a title term, so neither norm is zero. */
function cosine(a: Vector, b: Vector): number {
  let dot = 0;
  for (const [term, weight] of a.weights) dot += weight * (b.weights.get(term) ?? 0);
  return dot / (a.norm * b.norm);
}

/** 0 when the pair cannot be one story, otherwise how alike they are (0–1). */
export function similarity(a: StoryText, b: StoryText, corpus: Corpus): number {
  if (versionsConflict(a.title, b.title)) return 0;
  const left = corpus.vector(a);
  const right = corpus.vector(b);
  const shared = [...left.title].filter((term) => right.title.has(term)).length;
  return shared < MIN_SHARED_TERMS ? 0 : cosine(left, right);
}

export function withinWindow(a: Date, b: Date): boolean {
  return Math.abs(a.getTime() - b.getTime()) <= STORY_WINDOW_HOURS * HOUR_MS;
}

export type Group<T extends StoryCandidate, Id> = { id: Id | null; members: T[] };

/**
 * Assigns each candidate to the group it resembles most, or starts a new one.
 * The score is the average over the group's members, not its closest member: a chain
 * of near-matches must not drag unrelated stories into one pile.
 */
export function groupStories<T extends StoryCandidate, Id>(
  candidates: readonly T[],
  existing: readonly { id: Id; members: readonly T[] }[] = [],
): Group<T, Id>[] {
  const groups: Group<T, Id>[] = existing.map((story) => ({ id: story.id, members: [...story.members] }));
  const corpus = buildCorpus([...groups.flatMap((group) => group.members), ...candidates]);
  const ordered = [...candidates].sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());

  for (const candidate of ordered) {
    let best: Group<T, Id> | null = null;
    let bestScore = MATCH_THRESHOLD;
    for (const group of groups) {
      if (!group.members.some((member) => withinWindow(member.publishedAt, candidate.publishedAt))) continue;
      const score =
        group.members.reduce((sum, member) => sum + similarity(member, candidate, corpus), 0) / group.members.length;
      if (score >= bestScore) {
        best = group;
        bestScore = score;
      }
    }
    if (best) best.members.push(candidate);
    else groups.push({ id: null, members: [candidate] });
  }
  return groups;
}
