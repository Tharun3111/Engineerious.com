import type { Metadata } from "next";
import Link from "next/link";

import { AiSignalList } from "@/components/AiSignalList";
import { readingTime } from "@/components/DailyEdition";
import { HeroCalendar } from "@/components/HeroCalendar";
import { EvidenceRail } from "@/components/EvidenceRail";
import { AiLabel } from "@/components/Explanation";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PostList } from "@/components/PostList";
import { ScopeBlock } from "@/components/ScopeBlock";
import { ReaderStories } from "@/components/ReaderStories";
import { StoryFeed } from "@/components/StoryFeed";
import { addDays } from "@/lib/calendar";
import { getCalendar } from "@/lib/calendar-queries";
import { getPublishedWritingPosts } from "@/lib/content/blog";
import { featuredPosts } from "@/lib/content/related";
import {
  getCuratedAiSignals,
  type CuratedAiQueryResult,
} from "@/lib/curated-ai-queries";
import { deriveDailyQuickSheet } from "@/lib/daily-brief";
import { describeIssue, getLatestIssue, type IssueResult } from "@/lib/daily-issues";
import { getPillar } from "@/lib/pillars";
import { SITE_TAGLINE } from "@/lib/site";
import { getStories } from "@/lib/story-queries";
import { isoDate } from "@/lib/time";

export const revalidate = 300;

const HOME_STORIES = 7;
const HERO_DAYS = 7;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const DAILY_HEADING = "font-display mt-2 max-w-[30ch] text-balance text-[24px] font-semibold leading-[1.3] tracking-[-0.025em] sm:text-[29px]";

export function DailyHomeModule({ result: { issue, error } }: { result: IssueResult }) {
  if (!issue) {
    return (
      <div data-feed-state={error ? "unavailable" : "empty"}>
        <h2 id="daily-home-title" className={DAILY_HEADING}>
          {error ? "The Daily could not load." : "The first daily edition is not out yet."}
        </h2>
        <p className="mt-4 max-w-[62ch] text-[15px] leading-7 text-muted">
          {error ? "Refresh the page in a few minutes." : "It is built each morning from the top stories, with links to every source."}
        </p>
      </div>
    );
  }

  if (issue.kind === "automatic") {
    const first = issue.edition.stories.find(({ explanation }) => explanation);
    return (
      <article data-feed-state="published">
        <h2 id="daily-home-title" className={DAILY_HEADING}>
          <Link href={`/daily/${issue.date}`} className="hover:text-accent">
            {describeIssue(issue).title}
          </Link>
        </h2>
        <p className="mt-3 flex flex-wrap items-center gap-3 text-[15px] leading-7 text-muted">
          {readingTime(issue.edition)} {first && <AiLabel />}
        </p>
        {first?.explanation && (
          <p className="mt-4 max-w-[62ch] text-[16px] leading-7">
            <strong className="font-semibold">{first.story.title}. </strong>
            {first.explanation.whyItMatters}
          </p>
        )}
        <Link href={`/daily/${issue.date}`} className="btn btn-secondary mt-5">
          Read this edition
        </Link>
      </article>
    );
  }

  const latest = issue.entry;
  const quickSheet = deriveDailyQuickSheet(latest.brief);
  return (
    <article data-feed-state="published">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow">Latest Daily Brief</p>
        <span className="pill pill-accent">Human approved</span>
      </div>
      <p className="mt-4 text-[13px] text-muted">
        <time dateTime={latest.date}>{latest.date}</time> &middot; {quickSheet.sourceCount}{" "}
        {quickSheet.sourceCount === 1 ? "source" : "sources"}
      </p>
      <h2
        id="daily-home-title"
        className="font-display mt-2 max-w-[30ch] text-balance text-[24px] font-semibold leading-[1.3] tracking-[-0.025em] sm:text-[29px]"
      >
        <Link href={`/daily/${latest.date}`} className="hover:text-accent">
          {latest.brief.title}
        </Link>
      </h2>
      <p className="mt-4 max-w-[62ch] text-[15px] leading-7 text-muted">
        {latest.brief.summary}
      </p>

      <dl className="mt-5 divide-y divide-rule border-y border-rule">
        <div className="grid gap-1 py-3.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-5">
          <dt className="section-label">{quickSheet.biggestStory.label}</dt>
          <dd>
            <p className="text-[14px] font-semibold leading-5">{quickSheet.biggestStory.title}</p>
            <p className="mt-1 text-[13.5px] leading-5 text-muted">
              {quickSheet.biggestStory.detail}
            </p>
          </dd>
        </div>
        <div className="grid gap-1 py-3.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-5">
          <dt className="section-label">Human perspective</dt>
          <dd>
            <p className="text-[14px] font-semibold leading-5">Editor&rsquo;s take</p>
            <p className="mt-1 text-[13.5px] leading-5 text-muted">{quickSheet.myTake.detail}</p>
          </dd>
        </div>
      </dl>

      <Link
        href={`/daily/${latest.date}`}
        className="mt-4 inline-flex min-h-11 items-center text-[12.5px] font-medium text-accent hover:underline"
      >
        Read the reviewed brief <span aria-hidden="true">&nbsp;&rarr;</span>
      </Link>
    </article>
  );
}

export function AiHomeModule({ result }: { result: CuratedAiQueryResult }) {
  if (result.signals.length === 0) return null;

  return (
    <section aria-labelledby="ai-home-title">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-fg pb-3">
        <div>
          <p className="section-label">Important AI developments</p>
          <h2 id="ai-home-title" className="font-display mt-1 text-[21px] font-semibold">
            Reviewed signal, not a raw feed
          </h2>
        </div>
        <Link
          href="/ai"
          className="inline-flex min-h-11 items-center text-[13px] font-medium text-accent hover:underline"
        >
          Open the AI desk <span aria-hidden="true">&nbsp;&rarr;</span>
        </Link>
      </div>
      <AiSignalList signals={result.signals} error={result.error} />
    </section>
  );
}

export default async function HomePage() {
  const today = isoDate(new Date());
  const [posts, latestDaily, curatedAi, topStories, { calendar }] = await Promise.all([
    getPublishedWritingPosts(),
    getLatestIssue(),
    getCuratedAiSignals({ limit: 3 }),
    getStories({ limit: HOME_STORIES, keepLastGood: true }),
    getCalendar({ from: addDays(today, 1 - HERO_DAYS), to: today }, today),
  ]);
  // An editorial pick leads when there is one; otherwise the newest entry does.
  const picks = featuredPosts(posts);
  const latest = picks[0] ?? posts[0];
  const moreWriting = posts.filter((post) => post.slug !== latest?.slug).slice(0, 3);
  const startHere = picks.filter((post) => post.slug !== latest?.slug).slice(0, 4);
  const latestPillar = latest ? getPillar(latest.pillar) : undefined;

  return (
    <div className="space-y-14 pb-10 sm:space-y-20 sm:pb-14">
      <section className="full-bleed hero-field">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-16 lg:px-8 lg:py-20">
          <div className="lg:pt-14">
            <h1 className="font-display max-w-[12ch] text-balance text-[44px] leading-[0.98] sm:text-[68px] lg:text-[80px]">{SITE_TAGLINE}</h1>
            <p className="mt-6 max-w-[44ch] text-[18px] leading-[1.6] text-field-muted sm:text-[20px]">
              One story a day that people in your job should know. Miss a week, and catch up in five minutes.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/calendar" className="btn btn-sun">Open the calendar</Link>
              <Link href="/news" className="btn btn-on-field">See all AI news</Link>
            </div>
          </div>
          {calendar.stories.length > 0 && <HeroCalendar calendar={calendar} />}
        </div>
      </section>

      <ReaderStories count={HOME_STORIES}>
        <StoryFeed
          feed={topStories}
          featureFirst
          headingLevel="h3"
          emptyMessage="No stories yet. New ones appear here after the next news update."
        />
      </ReaderStories>

      <section
        aria-labelledby="daily-home-title"
        className="border-b border-rule pb-12"
      >
        <DailyHomeModule result={latestDaily} />
      </section>

      <section aria-labelledby="latest-writing-title">
        <div className="flex items-baseline justify-between gap-4 border-b border-fg pb-2.5">
          <div>
            <p className="section-label">{latest?.featured ? "Lead story" : "Latest writing"}</p>
            <h2 id="latest-writing-title" className="sr-only">Latest writing</h2>
          </div>
          <Link href="/blog" className="text-[13px] font-medium text-accent hover:underline">
            All writing <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>

        {latest ? (
          <article className="grid gap-6 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.75fr)] lg:gap-12">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                <span className="ver">{isoDate(latest.date)}</span>
                <span aria-hidden="true">&middot;</span>
                <span className="ver">{latest.readingMinutes} min</span>
                {latestPillar && <span className="pill pill-accent">{latestPillar.name}</span>}
              </div>
              <h3 className="font-display mt-3 max-w-[32ch] text-balance text-[22px] font-semibold leading-[1.35] tracking-[-0.02em]">
                <Link href={`/blog/${latest.slug}`} className="hover:text-accent">
                  {latest.title}
                </Link>
              </h3>
              <p className="mt-3 max-w-[62ch] text-[14.5px] leading-6 text-muted">{latest.dek}</p>
            </div>
            <ScopeBlock teaches={latest.teaches} notCovered={latest.notCovered} />
          </article>
        ) : (
          <div data-feed-state="empty" className="py-8">
            <p className="max-w-[58ch] text-[15px] leading-7 text-muted">
              No writing is public yet. Drafts stay private until the claims, sources,
              and authorship are ready to stand behind.
            </p>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
          <PostList id="more-writing-title" label="More writing" posts={moreWriting} />
          <PostList
            id="start-here-title"
            label="Start here"
            posts={startHere}
            more={{ href: "/about#start-here", label: "Reading list" }}
          />
        </div>
      </section>

      <AiHomeModule result={curatedAi} />

      <EvidenceRail />

      <section className="grid gap-8 bg-surface p-6 sm:p-8 lg:grid-cols-[minmax(16rem,0.65fr)_minmax(0,1.35fr)] lg:gap-12">
        <div>
          <p className="eyebrow">Proof Loop newsletter</p>
          <h2 className="font-display mt-2 max-w-[18ch] text-[22px] font-semibold leading-snug">
            Useful work, when it is ready.
          </h2>
        </div>
        <NewsletterCTA
          variant="compact"
          hideHeading
          blurb="Get AI engineering notes when they are ready. A person reviews every email, and there is no automatic daily send."
        />
      </section>
    </div>
  );
}
