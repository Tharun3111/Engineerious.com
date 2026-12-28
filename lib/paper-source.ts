import { z } from "zod";

import type { RawItem } from "@/lib/adapters/types";
import { env } from "@/lib/env";
import { errorMessage } from "@/lib/error-message";
import { arxivUrl, PAPER_ID } from "@/lib/papers";
import { SOURCE_WEIGHTS } from "@/lib/sources";

/** Public list of papers people submit and vote on. We keep the votes, the code link and arXiv's own details. */
const PAPERS_URL = "https://huggingface.co/api/daily_papers?limit=100";
const TIMEOUT_MS = 20_000;
/**
 * The plain list reaches back only two or three days, so each day is also read by its date. That
 * fills "This month", keeps votes current, and repairs any day a run missed. A few more than 30,
 * because the month counts back from the newest listing, which can be days old.
 */
const HISTORY_DAYS = 35;
const HISTORY_AT_ONCE = 12;
const HISTORY_TIMEOUT_MS = 10_000;
const MIN_ABSTRACT_CHARS = 100;
const MAX_AUTHORS = 200;
const EXCERPT_CHARS = 280;

/** A paper with this many votes is news, not only a paper. */
export const NEWS_VOTES = 40;
const NEWS_PER_RUN = 5;
const NEWS_DAYS = 4;

export type SourcePaper = {
  id: string;
  title: string;
  abstract: string;
  authors: string[];
  publishedAt: Date;
  listedOn: string;
  votes: number;
  repoUrl: string | null;
};

const oneLine = z.string().transform((text) => text.replace(/\s+/g, " ").trim());
const entrySchema = z.object({
  paper: z.object({
    id: z.string().regex(PAPER_ID),
    title: oneLine.pipe(z.string().min(5).max(500)),
    summary: oneLine.pipe(z.string().min(MIN_ABSTRACT_CHARS).max(10_000)),
    authors: z.array(z.object({ name: oneLine })),
    publishedAt: z.coerce.date(),
    submittedOnDailyAt: z.coerce.date(),
    upvotes: z.number().int().nonnegative(),
    githubRepo: z.string().nullish(),
  }),
});

/** Only a plain project address: the field is typed in by whoever submitted the paper. */
function repoUrl(value: string | null | undefined): string | null {
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(value?.trim() ?? "");
  return match ? `https://github.com/${match[1]}/${match[2]}` : null;
}

/** Drops entries we cannot read. */
function readPapers(body: unknown): SourcePaper[] {
  const papers = new Map<string, SourcePaper>();
  for (const entry of Array.isArray(body) ? body : []) {
    const parsed = entrySchema.safeParse(entry);
    if (!parsed.success) continue;
    const { paper } = parsed.data;
    papers.set(paper.id, {
      id: paper.id,
      title: paper.title,
      abstract: paper.summary,
      authors: paper.authors.map(({ name }) => name).filter(Boolean).slice(0, MAX_AUTHORS),
      publishedAt: paper.publishedAt,
      listedOn: paper.submittedOnDailyAt.toISOString().slice(0, 10),
      votes: paper.upvotes,
      repoUrl: repoUrl(paper.githubRepo),
    });
  }
  return [...papers.values()];
}

/** Throws when nothing is readable, so an API change is noticed. */
export function parsePapers(body: unknown): SourcePaper[] {
  const papers = readPapers(body);
  if (papers.length === 0) throw new Error("The papers list had nothing readable in it");
  return papers;
}

async function getList(url: string, timeout: number): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: "application/json", ...(env.hfToken ? { authorization: `Bearer ${env.hfToken}` } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`Papers list: ${response.status} ${response.statusText}`);
  return response.json();
}

/** One past day. Weekends are empty, and a day that fails is read again tomorrow. */
async function fetchDay(day: string): Promise<SourcePaper[]> {
  try {
    return readPapers(await getList(`${PAPERS_URL}&date=${day}`, HISTORY_TIMEOUT_MS));
  } catch (error) {
    console.warn(`[papers] ${day} could not be read:`, errorMessage(error));
    return [];
  }
}

/** The newest papers and those of the last few weeks, once each. Fails only when the newest cannot be read. */
export async function fetchPapers(now = new Date()): Promise<SourcePaper[]> {
  const latest = parsePapers(await getList(PAPERS_URL, TIMEOUT_MS));
  const days = Array.from({ length: HISTORY_DAYS }, (_, i) => new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10));
  const past: SourcePaper[] = [];
  for (let i = 0; i < days.length; i += HISTORY_AT_ONCE) {
    past.push(...(await Promise.all(days.slice(i, i + HISTORY_AT_ONCE).map(fetchDay))).flat());
  }
  return [...new Map([...past, ...latest].map((paper) => [paper.id, paper])).values()];
}

/** The most popular recent papers, as items the news run can group into stories. */
export function paperNews(papers: readonly SourcePaper[], now: Date): RawItem[] {
  const since = new Date(now.getTime() - NEWS_DAYS * 86_400_000).toISOString().slice(0, 10);
  return papers
    .filter((paper) => paper.votes >= NEWS_VOTES && paper.listedOn >= since)
    .sort((a, b) => b.votes - a.votes)
    .slice(0, NEWS_PER_RUN)
    .map((paper) => ({
      type: "news",
      title: paper.title,
      url: arxivUrl(paper.id),
      summary: paper.abstract.length > EXCERPT_CHARS ? `${paper.abstract.slice(0, EXCERPT_CHARS - 1).trimEnd()}…` : paper.abstract,
      source: "arXiv",
      sourceSlug: "hf-papers",
      sourceWeight: SOURCE_WEIGHTS.papers,
      author: paper.authors[0] ?? null,
      points: paper.votes,
      // It is news on the day people could first vote on it, which can be days after it was
      // posted. Without a date it counted as new when we found it, and outranked everything.
      publishedAt: new Date(paper.listedOn),
      raw: { feedText: paper.abstract },
    }));
}
