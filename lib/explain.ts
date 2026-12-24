import { createHash } from "node:crypto";

import { and, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";

import { aiSpend, items, siteSettings, stories, storyExplanations } from "@/db/schema";
import type { Database } from "@/lib/db";
import { env } from "@/lib/env";
import { draftExplanation, ExplainSetupError, worstCaseMicroUsd } from "@/lib/explain-model";
import { checkDraft, hasEnoughText, NOT_ENOUGH, type ReportInput } from "@/lib/explain-rules";
import { cleanHeadline } from "@/lib/story-cluster";
import { storyScore } from "@/lib/ranking";
import { storyItemSelection } from "@/lib/story-build";
import { byTime, itemTime, type StoryItem } from "@/lib/stories";

export const EXPLANATIONS_SETTING = "explanations";

const HOUR_MS = 3_600_000;
const CANDIDATE_HOURS = 48;
const MAX_CANDIDATES = 200;
const MAX_STORIES_PER_RUN = 40;
const WORKERS = 4;
/** Drafts per run, then runs per version of a story, before settling for the headline. */
const DRAFTS_PER_RUN = 2;
const MAX_RUNS = 2;
const MAX_REPORTS = 8;
const MAX_REPORT_CHARS = 1_500;

export type ExplainResult = {
  status: "done" | "off" | "not configured" | "failed";
  written: number;
  rejected: number;
  errors: number;
  /** Stories left for the next run because the budget or the time ran out. */
  waiting: number;
  error: string | null;
};

/** On unless an admin has switched it off. */
export async function explanationsEnabled(db: Database): Promise<boolean> {
  const [row] = await db.select({ enabled: siteSettings.enabled }).from(siteSettings).where(eq(siteSettings.key, EXPLANATIONS_SETTING));
  return row?.enabled ?? true;
}

export async function setExplanationsEnabled(db: Database, enabled: boolean): Promise<void> {
  const value = { enabled, updatedAt: new Date() };
  await db.insert(siteSettings).values({ key: EXPLANATIONS_SETTING, ...value }).onConflictDoUpdate({ target: siteSettings.key, set: value });
}

/** What the model may read. A submitted link's text is a stranger's note, not reporting. */
export function toReports(members: readonly StoryItem[]): ReportInput[] {
  return members
    .filter((item) => item.sourceSlug !== "submission")
    .sort((a, b) => b.sourceWeight - a.sourceWeight || byTime(a, b))
    .slice(0, MAX_REPORTS)
    .map((item) => {
      const feedText = (item.rawJson as { feedText?: unknown } | null)?.feedText;
      const text = typeof feedText === "string" ? feedText : (item.summary ?? "");
      return { id: item.id, publisher: item.source, title: cleanHeadline(item.title), text: text.slice(0, MAX_REPORT_CHARS), publishedAt: itemTime(item).toISOString().slice(0, 10) };
    });
}

function hashReports(reports: readonly ReportInput[]): string {
  return createHash("sha256").update(JSON.stringify([...reports].sort((a, b) => a.id - b.id))).digest("hex");
}

/**
 * Takes `amount` out of today's budget, or returns false. One statement, so parallel
 * calls and overlapping runs cannot spend past the cap between them.
 */
async function reserve(db: Database, day: string, amount: number): Promise<boolean> {
  const cap = Math.round(env.explainDailyBudgetUsd * 1_000_000);
  if (amount > cap) return false;
  const rows = await db
    .insert(aiSpend)
    .values({ day, microUsd: amount })
    .onConflictDoUpdate({
      target: aiSpend.day,
      set: { microUsd: sql`${aiSpend.microUsd} + ${amount}` },
      setWhere: sql`${aiSpend.microUsd} + ${amount} <= ${cap}`,
    })
    .returning({ day: aiSpend.day });
  return rows.length > 0;
}

/** Gives back what a call turned out not to cost. */
async function refund(db: Database, day: string, amount: number): Promise<void> {
  await db.update(aiSpend).set({ microUsd: sql`${aiSpend.microUsd} - ${amount}` }).where(eq(aiSpend.day, day));
}

type Candidate = { storyId: number; reports: ReportInput[]; inputHash: string; attempts: number };

async function findCandidates(db: Database, now: Date): Promise<Candidate[]> {
  const recent = await db
    .select({ id: stories.id, rankWeight: stories.rankWeight, firstPublishedAt: stories.firstPublishedAt })
    .from(stories)
    .where(and(isNull(stories.hiddenAt), gte(stories.lastPublishedAt, new Date(now.getTime() - CANDIDATE_HOURS * HOUR_MS))))
    .orderBy(desc(stories.rankWeight), desc(stories.id))
    .limit(MAX_CANDIDATES);
  if (recent.length === 0) return [];
  const ids = recent.map((story) => story.id);
  const [members, existing] = await Promise.all([
    db.select({ ...storyItemSelection, storyId: items.storyId }).from(items).where(and(inArray(items.storyId, ids), ne(items.status, "rejected"))),
    db.select().from(storyExplanations).where(inArray(storyExplanations.storyId, ids)),
  ]);
  const previous = new Map(existing.map((row) => [row.storyId, row]));

  return recent
    .sort((a, b) => storyScore(b.rankWeight, b.firstPublishedAt, now) - storyScore(a.rankWeight, a.firstPublishedAt, now))
    .flatMap((story): Candidate[] => {
      const reports = toReports(members.filter((member) => member.storyId === story.id));
      if (!hasEnoughText(reports)) return [];
      const inputHash = hashReports(reports);
      const row = previous.get(story.id);
      if (row?.inputHash !== inputHash) return [{ storyId: story.id, reports, inputHash, attempts: 0 }];
      if (row.error === null || row.attempts >= MAX_RUNS) return [];
      return [{ storyId: story.id, reports, inputHash, attempts: row.attempts }];
    })
    .slice(0, MAX_STORIES_PER_RUN);
}

/**
 * Writes explanations for the most important recent stories. Stops early, keeping what it
 * has, when the budget or `deadline` runs out. Safe to run again: finished stories are skipped.
 */
export async function explainStories(db: Database, { now = new Date(), deadline }: { now?: Date; deadline: number }): Promise<ExplainResult> {
  const result: ExplainResult = { status: "done", written: 0, rejected: 0, errors: 0, waiting: 0, error: null };
  if (!env.anthropicApiKey) return { ...result, status: "not configured" };
  if (env.explainDailyBudgetUsd === 0 || !(await explanationsEnabled(db))) return { ...result, status: "off" };

  const day = now.toISOString().slice(0, 10);
  const queue = await findCandidates(db, now);

  /** False when the time or the budget ran out first. */
  async function explain({ storyId, reports, inputHash, attempts }: Candidate): Promise<boolean> {
    let rejected: string | null = null;
    for (let draft = 0; draft < DRAFTS_PER_RUN; draft += 1) {
      const reserved = worstCaseMicroUsd(reports, rejected);
      if (Date.now() >= deadline || !(await reserve(db, day, reserved))) return false;
      // If the call dies midway we cannot know what it cost, so the reservation stands.
      const { value, microUsd } = await draftExplanation(reports, rejected);
      await refund(db, day, reserved - microUsd);

      const check = checkDraft(value, reports);
      const row = { inputHash, model: env.explainModel, updatedAt: new Date() };
      if (check.ok) {
        const saved = { ...row, content: check.content, attempts: attempts + 1, error: null };
        await db.insert(storyExplanations).values({ storyId, ...saved }).onConflictDoUpdate({ target: storyExplanations.storyId, set: saved });
        result.written += 1;
        return true;
      }
      rejected = check.reason;
      if (rejected === NOT_ENOUGH) break;
    }
    // An earlier version keeps showing: it still describes the reports it cites.
    const failed = { inputHash, model: env.explainModel, updatedAt: new Date(), attempts: rejected === NOT_ENOUGH ? MAX_RUNS : attempts + 1, error: rejected };
    await db.insert(storyExplanations).values({ storyId, ...failed }).onConflictDoUpdate({ target: storyExplanations.storyId, set: failed });
    result.rejected += 1;
    return true;
  }

  async function work(): Promise<void> {
    while (result.status === "done") {
      const next = queue.shift();
      if (!next) return;
      try {
        if (!(await explain(next))) {
          // Another worker may still get to it once its own call is refunded.
          queue.unshift(next);
          return;
        }
      } catch (error) {
        result.errors += 1;
        result.error = error instanceof Error ? error.message : String(error);
        console.error(`[explain] story ${next.storyId}:`, result.error);
        // A bad key or an empty balance fails every story the same way.
        if (error instanceof ExplainSetupError) result.status = "failed";
      }
    }
  }
  await Promise.all(Array.from({ length: WORKERS }, work));
  result.waiting = queue.length;
  return result;
}
