import type { Metadata } from "next";
import Link from "next/link";

import { AiLabel } from "@/components/Explanation";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PaperCredits } from "@/components/PaperCredits";
import { PaperList } from "@/components/PaperList";
import { feedAlternate, feedPath } from "@/lib/feeds";
import { getPapers } from "@/lib/paper-queries";
import { papersHref, PERIODS, rankPapers, readPaperQuery } from "@/lib/papers";

const SHOWN = 30;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const plain = papersHref(readPaperQuery(await searchParams)) === "/papers";
  return {
    title: "Popular AI papers",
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
  const summarised = shown.some((paper) => paper.summary);
  const chip = (href: string, label: string, current: boolean) => (
    <li key={href}>
      <Link href={href} aria-current={current ? "true" : undefined} className={`btn btn-sm ${current ? "btn-primary" : "btn-secondary"}`}>{label}</Link>
    </li>
  );

  return (
    <div className="space-y-10 py-10 sm:py-14">
      <header>
        <h1 className="font-display text-[30px] font-semibold leading-[1.2] tracking-[-0.035em] sm:text-[40px]">AI papers people are voting for</h1>
        <p className="mt-3 max-w-[62ch] text-[16px] leading-7 text-muted">
          The research getting attention now, with links to the paper and its code.
          {summarised && " The most popular papers come with a plain-language summary written by AI."}
        </p>
      </header>

      <nav aria-label="Filter papers">
        <ul className="flex flex-wrap gap-2">
          {PERIODS.map(({ key, label }) => chip(papersHref({ ...query, period: key }), label, query.period === key))}
          {chip(papersHref({ ...query, code: !query.code }), "With code", query.code)}
        </ul>
      </nav>

      <section aria-labelledby="papers-title" data-feed-state={error ? "error" : papers.length === 0 ? "empty" : "ok"}>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <h2 id="papers-title" className="font-display text-[20px] font-semibold">Most voted</h2>
          {summarised && <AiLabel />}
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
          <PaperList papers={shown} />
        )}
      </section>

      <a href={feedPath("papers")} className="inline-flex min-h-11 items-center text-[14.5px] text-accent underline underline-offset-2">RSS feed</a>

      <PaperCredits />
      <NewsletterCTA variant="compact" />
    </div>
  );
}
