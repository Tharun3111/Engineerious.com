/**
 * Hacker News ranking, from Paul Graham's news.arc:
 *
 *   score = (points - 1) / (age_hours + 2) ^ gravity     // gravity defaults to 1.8
 *
 * Engineerious launches without voting, so `sourceWeight` stands in for points: a
 * release straight from the Anthropic blog outranks an aggregator rewrite of it even
 * when both have zero votes. If/when upvotes ship, `points` starts moving and the
 * formula does not have to change.
 */

export const GRAVITY = 1.8;
export const POINTS_OFFSET = 1;
export const AGE_OFFSET_HOURS = 2;

export type RankInput = {
  points: number;
  sourceWeight: number;
  /** Prefer the source's own publish time; fall back to when we first saw it. */
  publishedAt: Date | null;
  firstSeen: Date;
};

/** Each further publisher outweighs the whole 1–5 source authority scale. */
const COVERAGE_BOOST = 6;

/**
 * Items decay within hours; stories are read about once a day. With the item offset
 * of 2, a lone link from this morning beat yesterday's most widely covered news.
 */
export const STORY_AGE_OFFSET_HOURS = 24;

/**
 * Votes alone may lift a story this far and no further. Stories publish without
 * review, so one popular link to an unknown site must not outrank confirmed news.
 */
const MAX_VOTE_BOOST = 2;

/** The points half of the formula, for a whole story. Breadth of coverage matters most. */
export function storyWeight(input: { sourceWeight: number; publishers: number; points: number }): number {
  return input.sourceWeight + COVERAGE_BOOST * (input.publishers - 1) + Math.min(MAX_VOTE_BOOST, Math.log2(1 + input.points / 10));
}

export function ageHours(input: Pick<RankInput, "publishedAt" | "firstSeen">, now = new Date()) {
  const t = (input.publishedAt ?? input.firstSeen).getTime();
  // Feeds occasionally publish a future timestamp; clamp so it cannot outrank everything.
  return Math.max(0, (now.getTime() - t) / 3_600_000);
}

export function computeScore(input: RankInput, now = new Date()): number {
  const effectivePoints = input.points - POINTS_OFFSET + input.sourceWeight;
  const decay = Math.pow(ageHours(input, now) + AGE_OFFSET_HOURS, GRAVITY);
  return effectivePoints / decay;
}

/** A story's rank right now. `rankWeight` comes from storyWeight. */
export function storyScore(rankWeight: number, firstPublishedAt: Date, now = new Date()): number {
  const hours = Math.max(0, (now.getTime() - firstPublishedAt.getTime()) / 3_600_000);
  return (rankWeight - POINTS_OFFSET) / Math.pow(hours + STORY_AGE_OFFSET_HOURS, GRAVITY);
}
