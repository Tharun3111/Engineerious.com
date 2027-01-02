import type { DailyBriefDraft } from "@/lib/daily-brief";
import { getDailyBriefArchive, getDailyBriefByDate, getLatestDailyBrief, type PublicDailyBrief } from "@/lib/daily-queries";
import { getEdition, getEditionList, type Edition } from "@/lib/explanation-queries";
import { MIN_EXPLAINED } from "@/lib/explanations";
import { longDate } from "@/lib/time";

/**
 * A day has one issue. A brief always replaces the automatic edition for the same date,
 * whether a person reviewed it or AI wrote it and nobody did ("written").
 */
export type DailyIssue =
  | { kind: "reviewed" | "written"; date: string; entry: PublicDailyBrief }
  | { kind: "automatic"; date: string; edition: Edition };

export type IssueSummary = {
  date: string;
  title: string;
  description: string;
  publishedAt: Date;
  /** False when there is too little on the page to offer search engines. */
  indexable: boolean;
} & ({ kind: "reviewed" | "written"; brief: DailyBriefDraft } | { kind: "automatic"; headlines: string[] });

export type IssueResult = { issue: DailyIssue | null; error: string | null };

function briefIssue(entry: PublicDailyBrief): DailyIssue {
  return { kind: entry.reviewed ? "reviewed" : "written", date: entry.date, entry };
}

export function describeIssue(issue: DailyIssue): IssueSummary {
  if (issue.kind !== "automatic") {
    const { brief, publishedAt } = issue.entry;
    return { kind: issue.kind, date: issue.date, title: brief.title, description: brief.summary, publishedAt, indexable: true, brief };
  }
  const { edition, date } = issue;
  return describeEdition(date, edition.createdAt, edition.stories.map(({ story }) => story.title), edition.stories.filter(({ explanation }) => explanation).length);
}

function describeEdition(date: string, createdAt: string, titles: string[], explained: number): IssueSummary {
  const headlines = titles.slice(0, 3);
  return {
    kind: "automatic", date, title: `AI news for ${longDate(date)}`, description: headlines.join("; "),
    publishedAt: new Date(createdAt), indexable: explained >= MIN_EXPLAINED, headlines,
  };
}

export async function getIssue(date: string): Promise<IssueResult> {
  const [reviewed, automatic] = await Promise.all([getDailyBriefByDate(date), getEdition(date)]);
  if (reviewed.brief) return { issue: briefIssue(reviewed.brief), error: null };
  if (automatic.edition) return { issue: { kind: "automatic", date, edition: automatic.edition }, error: null };
  return { issue: null, error: reviewed.error ?? automatic.error };
}

export async function getLatestIssue(): Promise<IssueResult> {
  const [{ brief, error }, list] = await Promise.all([getLatestDailyBrief(), getEditionList()]);
  const newest = list.editions[0];
  if (newest && (!brief || newest.date > brief.date)) {
    const { edition } = await getEdition(newest.date);
    if (edition) return { issue: { kind: "automatic", date: edition.date, edition }, error: null };
  }
  if (brief) return { issue: briefIssue(brief), error: null };
  return { issue: null, error: error ?? list.error };
}

/** Every day's issue, newest first. */
export async function getIssueArchive(limit = 100): Promise<{ issues: IssueSummary[]; error: string | null }> {
  const [reviewed, list] = await Promise.all([getDailyBriefArchive(limit), getEditionList()]);
  const byDate = new Map<string, IssueSummary>();
  for (const { date, createdAt, headlines, explainedCount } of list.editions) {
    byDate.set(date, describeEdition(date, createdAt, headlines, explainedCount));
  }
  for (const entry of reviewed.briefs) byDate.set(entry.date, describeIssue(briefIssue(entry)));
  const issues = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
  return { issues, error: reviewed.error ?? list.error };
}
