import Link from "next/link";

import { AudienceNotes } from "@/components/AudienceNotes";
import { AiLabel } from "@/components/Explanation";
import { ShareActions } from "@/components/ShareActions";
import { coverageLine } from "@/components/StoryCard";
import { describeIssue } from "@/lib/daily-issues";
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

function EditionEntry({ story, explanation }: EditionStory) {
  const reports = story.coverage.length;
  return (
    <article>
      <h2 className="font-display max-w-[36ch] text-pretty text-[21px] font-semibold leading-[1.35] tracking-[-0.02em] sm:text-[24px]">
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

/** The day's top stories, ranked by formula and explained by AI, with nobody reviewing first, and labelled so. */
export function DailyEdition({ edition, shareUrl }: { edition: Edition; shareUrl: string }) {
  const { title, description } = describeIssue({ kind: "automatic", date: edition.date, edition });
  const explained = edition.stories.some(({ explanation }) => explanation);
  return (
    <article data-feed-state="ok" className="max-w-[46rem]">
      <header className="border-b border-fg pb-7">
        <h1 className="font-display text-balance text-[30px] font-semibold leading-[1.25] tracking-[-0.03em] sm:text-[36px]">{title}</h1>
        <p className="mt-4 text-[18px] leading-7">{readingTime(edition)}.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-[14px] leading-6 text-muted">
          {explained && <AiLabel />}
          <p className="max-w-[58ch]">
            {explained
              ? "AI wrote these summaries from the linked reports. No person checked them first."
              : "Chosen automatically by who reported it and how recently. Summaries were not available for this edition."}{" "}
            <Link href="/editorial-standards#ai-explanations" className="text-accent underline underline-offset-2">
              How this works
            </Link>
          </p>
        </div>
      </header>
      <ol className="divide-y divide-rule">
        {edition.stories.map((entry) => (
          <li key={entry.story.id} className="py-8">
            <EditionEntry {...entry} />
          </li>
        ))}
      </ol>
      <section aria-labelledby="share-edition-title" className="border-y border-rule py-6">
        <h2 id="share-edition-title" className="text-[16px] font-semibold">Share this edition</h2>
        <ShareActions title={title} text={description} url={shareUrl} />
      </section>
    </article>
  );
}
