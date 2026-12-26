import Link from "next/link";

import { AiLabel } from "@/components/Explanation";
import { TopicTags } from "@/components/TopicTags";
import type { StoryNote } from "@/lib/reader-feed";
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
  /** The first story on a page: larger, on its topic's colour, and always shows its excerpt. */
  lead?: boolean;
  headingLevel?: "h2" | "h3";
}) {
  const several = story.coverage.length > 1;
  return (
    <article data-topic={story.topics[0]} className={`relative flex h-full flex-col ${lead ? "card story-lead p-6 sm:p-9" : "story"}`}>
      <Heading
        className={
          lead
            ? "font-display max-w-[24ch] text-balance text-[30px] leading-[1.1] sm:text-[36px] lg:text-[48px]"
            : "font-display text-pretty text-[21px] leading-[1.25]"
        }
      >
        {/* The whole entry is the target; the link's own text stays its name. */}
        <Link href={`/news/${story.slug}`} className="after:absolute after:inset-0 after:content-[''] hover:text-accent">
          {story.title}
        </Link>
      </Heading>
      {notes.map(({ label, text }) => (
        <p key={label} className={`mt-3 ${lead ? "max-w-[52ch] text-[18px] leading-7" : "text-[14px] leading-6"}`}>
          <strong className="font-semibold">{label}: </strong>
          {text}
        </p>
      ))}
      {notes.length > 0 && <p className="mt-3"><AiLabel /></p>}
      {story.excerpt && notes.length === 0 && (
        <p className={`mt-3 text-muted ${lead ? "max-w-[52ch] text-[18px] leading-7" : "line-clamp-3 text-[14px] leading-6"}`}>
          {story.excerpt}
        </p>
      )}
      <div className="mt-auto pt-4">
        <TopicTags topics={story.topics} />
        <p className="mt-2.5 text-[14px] leading-5 text-muted">
          {several && <span className="font-semibold text-fg">{story.coverage.length} reports: </span>}
          {coverageLine(story)}, <time dateTime={story.firstPublishedAt}>{timeAgo(story.firstPublishedAt)}</time>
        </p>
      </div>
    </article>
  );
}
