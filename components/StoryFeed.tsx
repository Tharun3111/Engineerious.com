import { StoryCard } from "@/components/StoryCard";
import type { StoryNote } from "@/lib/reader-feed";
import type { StoryFeed as Feed } from "@/lib/story-queries";

/** Keeps the data-feed-state contract: loading failure and "nothing yet" never look alike. */
export function StoryFeed({
  feed,
  notes,
  featureFirst = false,
  emptyMessage,
  headingLevel = "h2",
}: {
  feed: Feed;
  /** What stories mean for one kind of reader, by story id. */
  notes?: Readonly<Record<number, StoryNote[]>>;
  featureFirst?: boolean;
  emptyMessage: string;
  headingLevel?: "h2" | "h3";
}) {
  if (feed.error) {
    return (
      <div data-feed-state="error" role="alert" className="card p-6">
        <p className="font-semibold">News could not load</p>
        <p className="mt-1 text-[16px] text-muted">Refresh the page, or try again in a few minutes.</p>
      </div>
    );
  }
  if (feed.stories.length === 0) {
    return (
      <div data-feed-state="empty" className="card p-6">
        <p className="max-w-2xl text-[16px] leading-7 text-muted">{emptyMessage}</p>
      </div>
    );
  }
  // Notes make every entry tall, so beside them the first story takes one row, not two.
  const leadSpan = notes ? "sm:col-span-2" : "sm:col-span-2 lg:row-span-2";
  return (
    <ol data-feed-state="ok" data-feed-count={feed.stories.length} className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {feed.stories.map((story, index) => {
        const lead = featureFirst && index === 0;
        return (
          <li key={story.id} className={lead ? leadSpan : undefined}>
            <StoryCard story={story} notes={notes?.[story.id]} lead={lead} headingLevel={headingLevel} />
          </li>
        );
      })}
    </ol>
  );
}
