import Link from "next/link";

import { AiLabel } from "@/components/Explanation";
import { TopicTags } from "@/components/TopicTags";
import type { StoryNote } from "@/lib/reader-feed";
import type { StoryView } from "@/lib/stories";
import { longDate, timeAgo } from "@/lib/time";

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
  /** The first story on a page, across the full row. */
  lead?: boolean;
  headingLevel?: "h2" | "h3";
}) {
  const text = lead ? "mt-3 max-w-[58ch] text-[18px] leading-7" : "mt-2.5 text-[16px] leading-6";
  return (
    <article className={lead ? "card card-hover story story-lead" : "card card-hover story"}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <TopicTags topics={story.topics.slice(0, lead ? undefined : 1)} />
        <time dateTime={story.firstPublishedAt} title={longDate(story.firstPublishedAt.slice(0, 10))} className="relative z-[1] ml-auto text-[14px] text-muted">{timeAgo(story.firstPublishedAt)}</time>
      </div>
      <Heading
        className={
          lead
            ? "font-display max-w-[34ch] text-pretty text-[24px] leading-[1.14] sm:text-[36px]"
            : "font-display text-pretty text-[18px] leading-[1.3] [overflow-wrap:anywhere] sm:text-[21px]"
        }
      >
        {/* The whole entry is the target; the link's own text stays its name. */}
        <Link href={`/news/${story.slug}`} className="after:absolute after:inset-0 after:content-[''] hover:text-accent">
          {story.title}
        </Link>
      </Heading>
      {notes.map(({ label, text: note }) => (
        <p key={label} className={text}>
          <strong className="font-semibold">{label}: </strong>
          {note}
        </p>
      ))}
      {notes.length > 0 && <p className="mt-3"><AiLabel /></p>}
      {story.excerpt && notes.length === 0 && <p className={`${text} text-muted ${lead ? "" : "line-clamp-3"}`}>{story.excerpt}</p>}
      <p className="mt-auto pt-4 text-[14px] leading-5 text-muted">
        {story.coverage.length > 1 && `${story.coverage.length} reports: `}
        {coverageLine(story)}
      </p>
    </article>
  );
}
