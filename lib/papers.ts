import type { PaperSummary } from "@/db/schema";

export type { PaperSummary };

/** Dates are ISO text so the cache keeps them intact. */
export type PaperView = {
  id: string;
  title: string;
  abstract: string;
  authors: string[];
  publishedAt: string;
  listedOn: string;
  votes: number;
  repoUrl: string | null;
  summary: PaperSummary | null;
};

export const PAPER_ID = /^\d{4}\.\d{4,5}$/;

export const arxivUrl = (id: string) => `https://arxiv.org/abs/${id}`;

/** The arXiv id in a link to the abstract, PDF or HTML page, any version. */
export function paperIdFromUrl(url: string): string | null {
  return /^https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?\/?(?:[?#].*)?$/i.exec(url.trim())?.[1] ?? null;
}

const NAMED_AUTHORS = 3;

export function authorLine(authors: readonly string[]): string {
  if (authors.length <= NAMED_AUTHORS) return authors.join(", ");
  return `${authors.slice(0, NAMED_AUTHORS - 1).join(", ")} and ${authors.length - NAMED_AUTHORS + 1} others`;
}

/** A page with only a borrowed abstract adds nothing to arXiv's own. */
export const isIndexablePaper = (paper: Pick<PaperView, "summary">) => paper.summary !== null;

export const PERIODS = [
  { key: "week", label: "This week", days: 7 },
  { key: "month", label: "This month", days: 30 },
] as const;
export type Period = (typeof PERIODS)[number]["key"];
export type PaperQuery = { period: Period; code: boolean };

type SearchValues = Record<string, string | string[] | undefined>;

export function readPaperQuery(values: SearchValues): PaperQuery {
  return { period: values.period === "month" ? "month" : "week", code: values.code === "1" };
}

export function papersHref({ period, code }: PaperQuery): string {
  const params = new URLSearchParams();
  if (period !== "week") params.set("period", period);
  if (code) params.set("code", "1");
  return params.size > 0 ? `/papers?${params}` : "/papers";
}

/** Each view's own title, so tabs and bookmarks can be told apart. */
export function papersTitle({ period, code }: PaperQuery): string {
  return `Popular AI papers${period === "month" ? " this month" : ""}${code ? " with code" : ", explained"}`;
}

const DAY_MS = 86_400_000;

/** The first and last day a period covers. Null when there are no papers. */
export function periodDates(all: readonly PaperView[], period: Period): { from: string; to: string } | null {
  if (all.length === 0) return null;
  const newest = Math.max(...all.map((paper) => Date.parse(paper.listedOn)));
  const { days } = PERIODS.find(({ key }) => key === period)!;
  const day = (time: number) => new Date(time).toISOString().slice(0, 10);
  return { from: day(newest - (days - 1) * DAY_MS), to: day(newest) };
}

/**
 * Most votes first. Days count back from the newest listing, not from today, so a
 * holiday or a missed sync does not empty the page.
 */
export function rankPapers(all: readonly PaperView[], { period, code }: PaperQuery): PaperView[] {
  const from = periodDates(all, period)?.from ?? "";
  return all
    .filter((paper) => paper.listedOn >= from && (!code || paper.repoUrl !== null))
    .sort((a, b) => b.votes - a.votes || b.listedOn.localeCompare(a.listedOn) || b.id.localeCompare(a.id));
}
