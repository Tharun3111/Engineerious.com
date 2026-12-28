import Link from "next/link";

import { CutNumber } from "@/components/CutNumber";
import { AiLabel } from "@/components/Explanation";
import { cutFor } from "@/lib/day-paper";
import type { StoryNote } from "@/lib/reader-feed";
import type { StoryView } from "@/lib/stories";
import { storyTopicLabel } from "@/lib/story-topics";
import { timeAgo } from "@/lib/time";

const NAMED_PUBLISHERS = 3;

/** "Reuters, Bloomberg and 2 more", each publisher once, in order of publication. */
export function coverageLine(story: StoryView): string {
  const names = [...new Set(story.coverage.map((report) => report.publisher))];
  if (names.length === 1) return names[0];
  const shown = names.slice(0, NAMED_PUBLISHERS);
  const hidden = names.length - shown.length;
  if (hidden > 0) return `${shown.join(", ")} and ${hidden} more`;
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

export function StoryCard({
  story,
  notes = [],
  lead = false,
  headingLevel: Heading = "h2",
}: {
  story: StoryView;
  /** Written by AI. They replace the excerpt, which covers the same ground. */
  notes?: readonly StoryNote[];
  /** The first story on a page: printed on its topic's paper, not on a tint of it. */
  lead?: boolean;
  headingLevel?: "h2" | "h3";
}) {
  const topics = story.topics.flatMap((slug) => storyTopicLabel(slug) ?? []).join(", ");
  const { paper, inside } = cutFor([story]);
  const body = (
    <>
      <Heading
        className={
          lead
            ? "font-display max-w-[24ch] text-pretty text-[30px] leading-[1.04] sm:text-[48px]"
            : "font-display text-pretty text-[21px] leading-[1.2] [overflow-wrap:anywhere]"
        }
      >
        {/* The whole entry is the target; the link's own text stays its name. */}
        <Link href={`/news/${story.slug}`} className="after:absolute after:inset-0 after:content-[''] hover:text-accent">
          {story.title}
        </Link>
      </Heading>
      {notes.map(({ label, text }) => (
        <p key={label} className={lead ? "mt-4 max-w-[52ch] text-[18px] leading-7 sm:text-[21px] sm:leading-8" : "mt-2.5 text-[16px] leading-6"}>
          <strong className="font-semibold">{label}: </strong>
          {text}
        </p>
      ))}
      {notes.length > 0 && <p className="mt-3"><AiLabel /></p>}
      {story.excerpt && notes.length === 0 && (
        <p className={lead ? "mt-4 max-w-[52ch] text-[18px] leading-7 sm:text-[21px] sm:leading-8" : "mt-2.5 line-clamp-3 text-[16px] leading-6 text-muted"}>
          {story.excerpt}
        </p>
      )}
      <div className="mt-auto flex items-end justify-between gap-6 pt-5">
        <p className="min-w-0 text-[14px] leading-5 text-muted">
          {story.coverage.length > 1 && `${story.coverage.length} reports: `}
          {coverageLine(story)}
        </p>
        {/* The day it broke, where a wide sheet has the room (.ticket-day). */}
        {lead && <span className="ticket-day"><CutNumber value={Number(story.firstPublishedAt.slice(8, 10))} inside={inside} /></span>}
      </div>
    </>
  );
  return (
    <article data-topic={paper} className={lead ? "ticket ticket-lead" : "ticket"}>
      <p data-topic={paper} className="ticket-stub paper">
        <span>{topics || "AI news"}</span>
        <time dateTime={story.firstPublishedAt}>{timeAgo(story.firstPublishedAt)}</time>
      </p>
      <div className={lead ? "ticket-sheet paper" : "ticket-sheet"}>{body}</div>
    </article>
  );
}
