import type { Metadata } from "next";
import Link from "next/link";

import { AiLabel } from "@/components/Explanation";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { HeadCount, PageHead } from "@/components/PageHead";
import { PaperCredits } from "@/components/PaperCredits";
import { PaperList, PaperPodium } from "@/components/PaperList";
import { ScrollToCurrent } from "@/components/ScrollToCurrent";
import { feedAlternate, feedPath } from "@/lib/feeds";
import { getPapers } from "@/lib/paper-queries";
import { papersHref, papersTitle, periodDates, PERIODS, rankPapers, readPaperQuery } from "@/lib/papers";
import { longDate } from "@/lib/time";

const SHOWN = 30;
const PODIUM = 3;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const query = readPaperQuery(await searchParams);
  const plain = papersHref(query) === "/papers";
  return {
    title: papersTitle(query),
    description: "The AI research papers people are voting for this week, with links to each paper and its code.",
    alternates: { canonical: "/papers", types: feedAlternate("papers") },
    // Filters repeat the same papers.
    ...(plain ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function PapersPage({ searchParams }: Props) {
  const query = readPaperQuery(await searchParams);
  const { papers, error } = await getPapers();
  const shown = rankPapers(papers, query).slice(0, SHOWN);
  const rest = shown.slice(PODIUM);
  const dates = periodDates(papers, query.period);
  const summarised = shown.some((paper) => paper.summary);
  const chip = (href: string, label: string, current: boolean) => (
    <li key={href}>
      <Link href={href} aria-current={current ? "true" : undefined} className="chip">{label}</Link>
    </li>
  );

  return (
    <div className="space-y-10">
      <PageHead
        aside={<HeadCount value={shown.length} label={shown.length === 1 ? "paper" : "papers"} />}
        foot={
          <ScrollToCurrent label="Filter papers" className="chips">
            <ul>
              {PERIODS.map(({ key, label }) => chip(papersHref({ ...query, period: key }), label, query.period === key))}
              {chip(papersHref({ ...query, code: !query.code }), "With code", query.code)}
            </ul>
          </ScrollToCurrent>
        }
      >
        <h1 className="font-display">AI papers people are voting for</h1>
        <p className="mt-4 max-w-[58ch] text-pretty text-[18px] leading-7 text-muted">
          The research getting attention now, with links to the paper and its code.
          {summarised && " The most popular papers come with a plain-language summary written by AI."}
        </p>
      </PageHead>

      <section aria-labelledby="papers-title" data-feed-state={error ? "error" : papers.length === 0 ? "empty" : "ok"}>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <h2 id="papers-title" className="font-display text-[24px] sm:text-[30px]">Most voted</h2>
          {summarised && <AiLabel />}
          {dates && <p className="w-full text-[14px] text-muted">Listed for voting from {longDate(dates.from)} to {longDate(dates.to)}.</p>}
        </div>
        {error ? (
          <p role="alert" className="card p-6">The papers could not load. Refresh the page to try again.</p>
        ) : papers.length === 0 ? (
          <p className="card p-6 text-muted">No papers yet. They appear here after the next daily update.</p>
        ) : shown.length === 0 ? (
          <p className="card p-6 text-muted">
            No recent paper comes with code. <Link href={papersHref({ ...query, code: false })} className="text-accent underline">Show all papers</Link>.
          </p>
        ) : (
          <>
            <PaperPodium papers={shown.slice(0, PODIUM)} />
            {rest.length > 0 && (
              <>
                <p className="mb-3 mt-10 text-[14px] text-muted">Each bar shows votes compared with the first paper.</p>
                <PaperList papers={rest} start={PODIUM + 1} most={shown[0].votes} />
              </>
            )}
          </>
        )}
      </section>

      <a href={feedPath("papers")} className="inline-flex min-h-11 items-center text-[14px] text-accent underline underline-offset-2">RSS feed</a>

      <PaperCredits />
      <NewsletterCTA variant="compact" />
    </div>
  );
}
