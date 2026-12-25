import Link from "next/link";

import { AiLabel } from "@/components/Explanation";
import type { StoryNote } from "@/lib/reader-feed";
import { storyTopicLabel } from "@/lib/story-topics";
import type { StoryView } from "@/lib/stories";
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
  /** The first card on a page: larger, and always shows its excerpt. */
  lead?: boolean;
  headingLevel?: "h2" | "h3";
}) {
  const several = story.coverage.length > 1;
  return (
    <article className={`card card-hover relative flex h-full flex-col ${lead ? "p-6 sm:p-7" : "p-5"}`}>
      <Heading
        className={
          lead
            ? "font-display max-w-[30ch] text-balance text-[22px] font-semibold leading-[1.3] tracking-[-0.025em] sm:text-[28px]"
            : "text-pretty text-[17px] font-semibold leading-snug tracking-[-0.01em]"
        }
      >
        {/* The whole card is the target; the link's own text stays its name. */}
        <Link href={`/news/${story.slug}`} className="after:absolute after:inset-0 after:content-[''] hover:text-accent">
          {story.title}
        </Link>
      </Heading>
      {notes.map(({ label, text }) => (
        <p key={label} className={`mt-3 ${lead ? "max-w-[64ch] text-[16px] leading-7" : "text-[14.5px] leading-6"}`}>
          <strong className="font-semibold">{label}: </strong>
          {text}
        </p>
      ))}
      {notes.length > 0 && <p className="mt-3"><AiLabel /></p>}
      {story.excerpt && notes.length === 0 && (
        <p className={`mt-3 text-muted ${lead ? "max-w-[64ch] text-[16px] leading-7" : "line-clamp-3 text-[14.5px] leading-6"}`}>
          {story.excerpt}
        </p>
      )}
      <div className="mt-auto pt-4 text-[13px] leading-5 text-muted">
        <p>
          {several && <span className="font-semibold text-fg">{story.coverage.length} reports: </span>}
          {coverageLine(story)}
        </p>
        <p className="mt-1 font-mono text-[11px]">
          <time dateTime={story.firstPublishedAt}>{timeAgo(story.firstPublishedAt)}</time>
          {story.topics.map((topic) => {
            const label = storyTopicLabel(topic);
            return label && <span key={topic}> · {label}</span>;
          })}
        </p>
      </div>
    </article>
  );
}
