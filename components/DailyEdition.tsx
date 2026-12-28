import Link from "next/link";

import { AudienceNotes } from "@/components/AudienceNotes";
import { CutNumber } from "@/components/CutNumber";
import { AiLabel } from "@/components/Explanation";
import { PageHead } from "@/components/PageHead";
import { ShareActions } from "@/components/ShareActions";
import { coverageLine } from "@/components/StoryCard";
import { TopicTags } from "@/components/TopicTags";
import { describeIssue } from "@/lib/daily-issues";
import { cutFor } from "@/lib/day-paper";
import type { Edition, EditionStory } from "@/lib/explanation-queries";

const WORDS_PER_MINUTE = 220;

/** Counts what is on screen before anything is opened. */
export function readingMinutes(edition: Edition): number {
  const text = edition.stories.map(({ story, explanation }) =>
    [story.title, ...(explanation ? [explanation.whatHappened, explanation.whyItMatters] : [story.excerpt ?? ""])].join(" "),
  );
  return Math.max(1, Math.round(text.join(" ").split(/\s+/).length / WORDS_PER_MINUTE));
}

export function readingTime(edition: Edition): string {
  const stories = edition.stories.length;
  const minutes = readingMinutes(edition);
  return `${stories} ${stories === 1 ? "story" : "stories"}, about ${minutes} ${minutes === 1 ? "minute" : "minutes"} to read`;
}

/** The way back from one day to the newest. */
export function DailyBack() {
  return (
    <nav aria-label="Breadcrumb" className="mb-2">
      <Link href="/daily" className="inline-flex min-h-11 items-center text-[16px] text-accent">Latest edition</Link>
    </nav>
  );
}

function EditionEntry({ story, explanation }: EditionStory) {
  const reports = story.coverage.length;
  return (
    <article>
      <TopicTags topics={story.topics.slice(0, 1)} />
      <h2 className="font-display mt-3 max-w-[30ch] text-pretty text-[24px] leading-[1.12] sm:text-[30px]">
        <Link href={`/news/${story.slug}`} className="hover:text-accent">
          {story.title}
        </Link>
      </h2>
      {explanation ? (
        <>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7">{explanation.whatHappened}</p>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7">
            <strong className="font-semibold">Why it matters: </strong>
            {explanation.whyItMatters}
          </p>
          <details className="group mt-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-[16px] font-medium text-accent">
              <span aria-hidden="true" className="mr-2 inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none">›</span>
              What it means for you<span className="sr-only">: {story.title}</span>
            </summary>
            <AudienceNotes explanation={explanation} />
          </details>
        </>
      ) : (
        story.excerpt && (
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7">
            {story.excerpt} <span className="text-muted">({story.lead.publisher})</span>
          </p>
        )
      )}
      <p className="mt-2 max-w-[58ch] text-[14px] leading-6 text-muted">
        Reported by {coverageLine(story)}.{" "}
        <Link href={`/news/${story.slug}`} className="inline-block py-2.5 text-accent underline-offset-2 hover:underline">
          {reports === 1 ? "See the source" : `See all ${reports} reports`}
          <span className="sr-only"> for {story.title}</span>
        </Link>
      </p>
    </article>
  );
}

/**
 * The day's top stories, ranked by formula and explained by AI, with nobody reviewing first,
 * and labelled so. Its header spans the page; the rest is one column of the page's grid.
 */
export function DailyEdition({ edition, shareUrl, back = false }: { edition: Edition; shareUrl: string; back?: boolean }) {
  const { title, description } = describeIssue({ kind: "automatic", date: edition.date, edition });
  const explained = edition.stories.some(({ explanation }) => explanation);
  const { paper, inside } = cutFor(edition.stories.map(({ story }) => story));
  return (
    <>
      <div className="lg:col-span-2">
        <PageHead topic={paper} aside={<CutNumber value={Number(edition.date.slice(-2))} inside={inside} />}>
          {back && <DailyBack />}
          <h1 className="font-display">{title}</h1>
          <p className="mt-4 text-[18px] leading-7 sm:text-[21px]">{readingTime(edition)}.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-[16px] leading-6">
            {explained && <AiLabel />}
            <p className="max-w-[58ch]">
              {explained
                ? "AI wrote these summaries from the linked reports. No person checked them first."
                : "Chosen automatically by who reported it and how recently. Summaries were not available for this edition."}{" "}
              <Link href="/editorial-standards#ai-explanations" className="text-accent">
                How this works
              </Link>
            </p>
          </div>
        </PageHead>
      </div>
      <article data-feed-state="ok" className="min-w-0">
        <ol className="mt-8 space-y-5">
          {edition.stories.map((entry) => (
            <li key={entry.story.id} className="card p-6 sm:p-9">
              <EditionEntry {...entry} />
            </li>
          ))}
        </ol>
        <section aria-labelledby="share-edition-title" className="card mt-5 p-6">
          <h2 id="share-edition-title" className="text-[16px] font-semibold">Share this edition</h2>
          <ShareActions title={title} text={description} url={shareUrl} />
        </section>
      </article>
    </>
  );
}
