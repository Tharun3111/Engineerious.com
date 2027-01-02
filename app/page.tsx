import type { Metadata } from "next";
import Link from "next/link";

import { AiSignalList } from "@/components/AiSignalList";
import { readingTime } from "@/components/DailyEdition";
import { EditionPreview } from "@/components/EditionPreview";
import { AiLabel } from "@/components/Explanation";
import { HeroCalendar } from "@/components/HeroCalendar";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PageHead } from "@/components/PageHead";
import { PostList } from "@/components/PostList";
import { ScopeBlock } from "@/components/ScopeBlock";
import { ReaderStories } from "@/components/ReaderStories";
import { Shortlists } from "@/components/Shortlists";
import { StoryFeed } from "@/components/StoryFeed";
import { addDays, newestPicks } from "@/lib/calendar";
import { getCalendar } from "@/lib/calendar-queries";
import { getPublishedWritingPosts } from "@/lib/content/blog";
import { featuredPosts } from "@/lib/content/related";
import {
  getCuratedAiSignals,
  type CuratedAiQueryResult,
} from "@/lib/curated-ai-queries";
import { deriveDailyQuickSheet } from "@/lib/daily-brief";
import { describeIssue, getLatestIssue, type IssueResult } from "@/lib/daily-issues";
import type { EditionStory } from "@/lib/explanation-queries";
import { getModels } from "@/lib/model-queries";
import { getPapers } from "@/lib/paper-queries";
import { getPillar } from "@/lib/pillars";
import { getRepos } from "@/lib/repo-queries";
import { SITE_DESCRIPTION, SITE_TAGLINE } from "@/lib/site";
import { getStories } from "@/lib/story-queries";
import { isoDate } from "@/lib/time";

export const revalidate = 300;

/** Full rows of three or two (.story-grid). */
const HOME_STORIES = 6;
/** Enough to fill those rows once the stories higher up the page are left out. */
const TOP_STORIES = 24;
const DAILY_STORIES = 3;
/** A week, and a day more for readers whose own date is behind the server's. */
const HERO_DAYS = 8;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const DAILY_HEADING = "font-display text-balance text-[24px] leading-[1.15] sm:text-[36px]";

export function DailyHomeModule({ result: { issue, error }, preview }: { result: IssueResult; /** Stories from the edition that the page has not shown yet. */ preview: readonly EditionStory[] }) {
  if (!issue) {
    return (
      <div data-feed-state={error ? "unavailable" : "empty"}>
        <h2 id="daily-home-title" className={DAILY_HEADING}>
          {error ? "The Daily could not load." : "The first daily edition is not out yet."}
        </h2>
        <p className="mt-4 max-w-[58ch] text-[16px] leading-7 text-muted">
          {error ? "Refresh the page in a few minutes." : "It is built each morning from the top stories, with links to every source."}
        </p>
      </div>
    );
  }

  if (issue.kind === "automatic") {
    const explained = issue.edition.stories.some(({ explanation }) => explanation);
    return (
      <article data-feed-state="published">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <div>
            <h2 id="daily-home-title" className={DAILY_HEADING}>
              <Link href={`/daily/${issue.date}`} className="hover:text-accent">
                {describeIssue(issue).title}
              </Link>
            </h2>
            <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
              {readingTime(issue.edition)}.{explained && " Written by AI from publishers' headlines and short excerpts. No person checked it first."}
            </p>
          </div>
          <Link href={`/daily/${issue.date}`} className="btn btn-secondary">Read this edition</Link>
        </div>
        {preview.length > 0 && <EditionPreview stories={preview} />}
      </article>
    );
  }

  const latest = issue.entry;
  const { reviewed } = latest;
  const quickSheet = deriveDailyQuickSheet(latest.brief);
  return (
    <article data-feed-state="published">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {reviewed ? <span className="pill pill-accent">Human approved</span> : <AiLabel />}
      </div>
      <p className="mt-4 text-[14px] text-muted">
        <time dateTime={latest.date}>{latest.date}</time> from {quickSheet.sourceCount}{" "}
        {quickSheet.sourceCount === 1 ? "source" : "sources"}
      </p>
      <h2 id="daily-home-title" className={DAILY_HEADING}>
        <Link href={`/daily/${latest.date}`} className="hover:text-accent">
          {latest.brief.title}
        </Link>
      </h2>
      <p className="mt-4 max-w-[58ch] text-[16px] leading-7 text-muted">
        {latest.brief.summary}
        {!reviewed && " Written by AI from the sources it links to. No person checked it first."}
      </p>

      <dl className="mt-5 divide-y divide-rule border-y border-rule">
        <div className="grid gap-1 py-3.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-5">
          <dt className="section-label">{quickSheet.biggestStory.label}</dt>
          <dd>
            <p className="text-[14px] font-semibold leading-5">{quickSheet.biggestStory.title}</p>
            <p className="mt-1 text-[14px] leading-5 text-muted">
              {quickSheet.biggestStory.detail}
            </p>
          </dd>
        </div>
        {quickSheet.myTake && (
          <div className="grid gap-1 py-3.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-5">
            <dt className="section-label">Human perspective</dt>
            <dd>
              <p className="text-[14px] font-semibold leading-5">Editor&rsquo;s take</p>
              <p className="mt-1 text-[14px] leading-5 text-muted">{quickSheet.myTake.detail}</p>
            </dd>
          </div>
        )}
      </dl>

      <Link
        href={`/daily/${latest.date}`}
        className="mt-4 inline-flex min-h-11 items-center text-[14px] font-medium text-accent hover:underline"
      >
        {reviewed ? "Read the reviewed brief" : "Read the full brief"}
      </Link>
    </article>
  );
}

export function AiHomeModule({ result }: { result: CuratedAiQueryResult }) {
  if (result.signals.length === 0) return null;

  return (
    <section aria-labelledby="ai-home-title">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-3">
        <div>
          <h2 id="ai-home-title" className="font-display mt-1 text-[21px]">
            Reviewed signal, not a raw feed
          </h2>
        </div>
        <Link
          href="/ai"
          className="inline-flex min-h-11 items-center text-[14px] font-medium text-accent hover:underline"
        >
          Open the AI desk
        </Link>
      </div>
      <AiSignalList signals={result.signals} error={result.error} />
    </section>
  );
}

export default async function HomePage() {
  const now = new Date();
  const today = isoDate(now);
  const [posts, latestDaily, curatedAi, topStories, { calendar }, { models }, { papers }, { repos }] = await Promise.all([
    getPublishedWritingPosts(),
    getLatestIssue(),
    getCuratedAiSignals({ limit: 3 }),
    getStories({ limit: TOP_STORIES, keepLastGood: true }),
    getCalendar({ from: addDays(today, 1 - HERO_DAYS), to: today }, today),
    getModels({ keepLastGood: true }),
    getPapers({ keepLastGood: true }),
    getRepos({ keepLastGood: true }),
  ]);
  // Each story appears once: under the calendar, in the daily brief, or in the list between them.
  const onCalendar = newestPicks(calendar);
  const edition = latestDaily.issue?.kind === "automatic" ? latestDaily.issue.edition.stories : [];
  const preview = edition.filter(({ story }) => !onCalendar.includes(story.id)).slice(0, DAILY_STORIES);
  const shown = [...onCalendar, ...preview.map(({ story }) => story.id)];
  const more = topStories.stories.filter(({ id }) => !shown.includes(id)).slice(0, HOME_STORIES);
  // An editorial pick leads when there is one; otherwise the newest entry does.
  const picks = featuredPosts(posts);
  const latest = picks[0] ?? posts[0];
  const moreWriting = posts.filter((post) => post.slug !== latest?.slug).slice(0, 3);
  const startHere = picks.filter((post) => post.slug !== latest?.slug).slice(0, 4);
  const latestPillar = latest ? getPillar(latest.pillar) : undefined;

  return (
    <div className="space-y-14 sm:space-y-20">
      <div>
        <PageHead>
          <h1 className="font-display">{SITE_TAGLINE}</h1>
          <p className="mt-4 max-w-[58ch] text-pretty text-[18px] leading-7 text-muted">{SITE_DESCRIPTION}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/daily" className="btn btn-primary">Read the latest AI brief</Link>
            <Link href="/you" className="btn btn-secondary">Personalise my feed</Link>
          </div>
        </PageHead>
        {calendar.stories.length > 0 && <HeroCalendar calendar={calendar} />}
      </div>

      {(more.length > 0 || topStories.stories.length === 0) && (
        <ReaderStories count={HOME_STORIES} shown={shown}>
          <StoryFeed
            feed={{ ...topStories, stories: more }}
            headingLevel="h3"
            emptyMessage="No stories yet. New ones appear here after the next news update."
          />
        </ReaderStories>
      )}

      <section aria-labelledby="daily-home-title">
        <DailyHomeModule result={latestDaily} preview={preview} />
      </section>

      <Shortlists models={models} papers={papers} repos={repos} now={now} />

      <section aria-labelledby="calendar-home-title" className="flex flex-col gap-5 border-y border-rule py-8 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 id="calendar-home-title" className="font-display text-[21px] leading-[1.2] sm:text-[24px]">Get your AI briefing alongside your meetings</h2>
          <p className="mt-1.5 max-w-[58ch] text-[16px] leading-6 text-muted">Add the story of the day for your role to Google Calendar, Outlook or Apple Calendar. Free, with no account here.</p>
        </div>
        <Link href="/calendar#subscribe" className="btn btn-secondary shrink-0 self-start">Add to my calendar</Link>
      </section>

      {latest && (
        <section aria-labelledby="latest-writing-title">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="latest-writing-title" className="font-display text-[24px] leading-[1.15] sm:text-[36px]">Latest writing</h2>
            <Link href="/blog" className="btn btn-secondary">All writing</Link>
          </div>
          <article className="card mt-6 grid gap-6 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.75fr)] lg:gap-12">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                <span className="ver">{isoDate(latest.date)}</span>
                <span className="ver">{latest.readingMinutes} min</span>
                {latestPillar && <span className="pill">{latestPillar.name}</span>}
              </div>
              <h3 className="font-display mt-3 max-w-[28ch] text-balance text-[24px] leading-[1.15] sm:text-[30px]">
                <Link href={`/blog/${latest.slug}`} className="hover:text-accent">
                  {latest.title}
                </Link>
              </h3>
              <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">{latest.dek}</p>
            </div>
            <ScopeBlock teaches={latest.teaches} notCovered={latest.notCovered} />
          </article>
          <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-12">
            <PostList id="more-writing-title" label="More writing" posts={moreWriting} />
            <PostList
              id="start-here-title"
              label="Start here"
              posts={startHere}
              more={{ href: "/about#start-here", label: "Reading list" }}
            />
          </div>
        </section>
      )}

      <AiHomeModule result={curatedAi} />

      <NewsletterCTA />
    </div>
  );
}
