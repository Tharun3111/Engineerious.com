import type { Metadata } from "next";
import Link from "next/link";

import { DailyBrief } from "@/components/DailyBrief";
import { DailyEdition } from "@/components/DailyEdition";
import { describeIssue, getIssueArchive, getLatestIssue } from "@/lib/daily-issues";
import { publicDailyRobots } from "@/lib/daily-queries";
import { env } from "@/lib/env";

export const revalidate = 300;

const ARCHIVE_SIZE = 30;
const DESCRIPTION = "One page a day with the top AI stories, why they matter, and links to every source.";

export async function generateMetadata(): Promise<Metadata> {
  const [{ issue }, { issues }] = await Promise.all([getLatestIssue(), getIssueArchive()]);
  const latest = issue && describeIssue(issue);
  const images = latest && [
    { url: `/daily/${latest.date}/opengraph-image`, width: 1200, height: 630, alt: `Engineerious Daily for ${latest.date}` },
  ];
  return {
    title: "Daily AI Brief",
    description: latest?.description ?? DESCRIPTION,
    alternates: { canonical: "/daily" },
    // Judged on the whole archive, so one thin day does not drop the page from search.
    robots: publicDailyRobots(issues.some((entry) => entry.indexable)),
    ...(latest && images
      ? {
          openGraph: { type: "website", title: latest.title, description: latest.description, url: "/daily", images },
          twitter: { card: "summary_large_image", title: latest.title, description: latest.description, images },
        }
      : {}),
  };
}

function formatArchiveDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00.000Z`));
}

export default async function DailyPage() {
  const [{ issue, error }, archive] = await Promise.all([getLatestIssue(), getIssueArchive()]);

  if (!issue) {
    const unavailable = Boolean(error || archive.error);
    return (
      <div className="mx-auto max-w-5xl py-10 sm:py-14">
        <h1 className="font-display max-w-[24ch] text-balance text-[28px] font-semibold leading-[1.25] tracking-[-0.03em] sm:text-[38px]">
          The day in AI, on one page.
        </h1>
        <p className="mt-4 max-w-[62ch] text-[16px] leading-7 text-muted">{DESCRIPTION}</p>
        <section data-feed-state={unavailable ? "unavailable" : "empty"} className="mt-10 border-y border-rule py-8">
          <h2 className="font-display text-[20px] font-semibold leading-snug">
            {unavailable ? "The Daily could not load." : "The first edition is not out yet."}
          </h2>
          <p className="mt-3 max-w-[58ch] text-[15px] leading-7 text-muted">
            {unavailable
              ? "Refresh the page in a few minutes, or read the latest stories instead."
              : "It is built each morning from the top stories. Until then, the latest stories are on the news page."}
          </p>
          <Link href="/news" className="btn btn-secondary mt-5">
            See all AI news
          </Link>
        </section>
      </div>
    );
  }

  const shareUrl = `${env.siteUrl.replace(/\/$/, "")}/daily/${issue.date}`;
  const previous = archive.issues.filter((entry) => entry.date !== issue.date).slice(0, ARCHIVE_SIZE);
  // A reviewed brief fills the width; an automatic edition leaves room beside it.
  const beside = issue.kind === "automatic";
  return (
    <div className={`mx-auto max-w-6xl py-10 sm:py-14 ${beside ? "lg:grid lg:grid-cols-[minmax(0,46rem)_minmax(0,1fr)] lg:gap-14" : ""}`}>
      {issue.kind === "reviewed" ? (
        <DailyBrief brief={issue.entry.brief} shareUrl={shareUrl} />
      ) : (
        <DailyEdition edition={issue.edition} shareUrl={shareUrl} />
      )}

      {previous.length > 0 && (
        <section aria-labelledby="daily-archive-title" className={`mt-14 ${beside ? "lg:mt-2" : ""}`}>
          <h2 id="daily-archive-title" className="font-display border-b border-fg pb-3 text-[18px] font-semibold">
            Earlier editions
          </h2>
          <ol className="divide-y divide-rule">
            {previous.map((entry) => (
              <li key={entry.date}>
                <Link href={`/daily/${entry.date}`} className="block py-4 hover:text-accent">
                  <time dateTime={entry.date} className="text-[13.5px] text-muted">
                    {formatArchiveDate(entry.date)}
                  </time>
                  {/* An automatic edition's title is only its date, so lead with its top story. */}
                  <span className="mt-1 block text-[15.5px] font-semibold leading-6">
                    {entry.kind === "reviewed" ? entry.title : entry.headlines[0]}
                  </span>
                  {entry.kind === "reviewed" && <span className="text-[13.5px] text-muted">Reviewed by an editor</span>}
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
