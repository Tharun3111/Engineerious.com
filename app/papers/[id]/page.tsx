import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { JsonLd } from "@/components/JsonLd";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PaperCredits } from "@/components/PaperCredits";
import { PaperList } from "@/components/PaperList";
import { PaperSummary } from "@/components/PaperSummary";
import { ReportProblem } from "@/components/ReportProblem";
import { ShareActions } from "@/components/ShareActions";
import { StoryFeed } from "@/components/StoryFeed";
import { env } from "@/lib/env";
import { getPaper, getPapers } from "@/lib/paper-queries";
import { arxivUrl, authorLine, isIndexablePaper, paperIdFromUrl, rankPapers, type PaperView } from "@/lib/papers";
import { SHARE_IMAGE, SITE_NAME } from "@/lib/site";
import { getStoriesLinking } from "@/lib/story-queries";
import { longDate } from "@/lib/time";

const MORE = 3;

type Props = { params: Promise<{ id: string }> };

const loadPaper = cache(getPaper);

const describe = (paper: PaperView) => paper.summary?.inShort ?? `A research paper by ${authorLine(paper.authors) || "authors named on arXiv"}, with links to the paper and any code.`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { paper, error } = await loadPaper((await params).id);
  // An outage must not tell search engines to drop a page that still exists.
  if (error) return { title: "AI papers" };
  if (!paper) return { title: "Paper not found", robots: { index: false, follow: false } };
  const title = paper.summary ? `${paper.title}, in plain words` : paper.title;
  const path = `/papers/${paper.id}`;
  return {
    title,
    description: describe(paper),
    alternates: { canonical: path },
    robots: { index: isIndexablePaper(paper), follow: true },
    openGraph: { type: "article", title, description: describe(paper), url: path, images: SHARE_IMAGE },
    twitter: { card: "summary_large_image", title, description: describe(paper), images: SHARE_IMAGE },
  };
}

export function paperJsonLd(paper: PaperView, siteUrl: string) {
  const site = siteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE_NAME, item: site },
      { "@type": "ListItem", position: 2, name: "AI papers", item: `${site}/papers` },
      { "@type": "ListItem", position: 3, name: paper.title, item: `${site}/papers/${paper.id}` },
    ],
  };
}

export default async function PaperPage({ params }: Props) {
  const { paper, error } = await loadPaper((await params).id);
  if (error) {
    return (
      <div data-feed-state="error" role="alert" className="py-16">
        <h1 className="font-display text-[26px] font-semibold">This paper could not load</h1>
        <p className="mt-3 text-muted">
          Refresh the page, or go back to <Link href="/papers" className="text-accent underline">AI papers</Link>.
        </p>
      </div>
    );
  }
  if (!paper) notFound();

  const [stories, { papers }] = await Promise.all([getStoriesLinking((url) => paperIdFromUrl(url) === paper.id), getPapers()]);
  const more = rankPapers(papers, { period: "week", code: false }).filter((other) => other.id !== paper.id).slice(0, MORE);

  return (
    <article data-feed-state="ok" className="py-8 sm:py-12">
      <JsonLd data={paperJsonLd(paper, env.siteUrl)} />
      <nav aria-label="Breadcrumb">
        <Link href="/papers" className="inline-flex min-h-11 items-center text-[14px] text-accent hover:underline">← AI papers</Link>
      </nav>

      <header className="max-w-[46rem]">
        <h1 className="font-display mt-2 text-balance text-[27px] font-semibold leading-[1.25] tracking-[-0.03em] sm:text-[36px]">{paper.title}</h1>
        <p className="mt-4 text-[15px] leading-7 text-muted">
          {[authorLine(paper.authors), longDate(paper.publishedAt.slice(0, 10)), `${paper.votes} ${paper.votes === 1 ? "vote" : "votes"}`].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={arxivUrl(paper.id)} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
            Read it on arXiv <span aria-hidden="true">↗</span>
          </a>
          {paper.repoUrl && (
            <a href={paper.repoUrl} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-secondary">
              See the code <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
      </header>

      {paper.summary ? (
        <PaperSummary summary={paper.summary} />
      ) : (
        <p className="mt-10 max-w-[46rem] text-[15px] leading-7 text-muted">This paper has no plain-language summary. Here is what its authors wrote.</p>
      )}

      <details open={!paper.summary} className="group mt-8 max-w-[46rem] border-y border-rule">
        <summary className="flex min-h-11 cursor-pointer items-center py-2 text-[14.5px] font-medium">
          <span aria-hidden="true" className="mr-2 inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none">›</span>
          The authors&rsquo; abstract
        </summary>
        <blockquote cite={arxivUrl(paper.id)} className="pb-5 text-[15.5px] leading-7">{paper.abstract}</blockquote>
      </details>

      {stories.length > 0 && (
        <section aria-labelledby="news-title" className="mt-14">
          <h2 id="news-title" className="font-display mb-5 text-[20px] font-semibold">In the news</h2>
          <StoryFeed feed={{ stories, hasMore: false, error: null }} emptyMessage="" headingLevel="h3" />
        </section>
      )}

      <section aria-label="Share" className="mt-12 max-w-[46rem]">
        <ShareActions title={paper.title} text={describe(paper)} url={`${env.siteUrl.replace(/\/$/, "")}/papers/${paper.id}`} />
      </section>
      <div className="mt-10 max-w-[46rem]">
        <ReportProblem about={{ paperId: paper.id }} />
      </div>

      {more.length > 0 && (
        <section aria-labelledby="more-title" className="mt-14">
          <h2 id="more-title" className="font-display mb-5 text-[20px] font-semibold">Popular this week</h2>
          <PaperList papers={more} />
        </section>
      )}
      <div className="mt-10"><PaperCredits /></div>
      <div className="mt-14"><NewsletterCTA variant="compact" /></div>
    </article>
  );
}
