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
  // Notes make every ticket tall, so beside them the first story takes one row, not two.
  const layout = featureFirst ? `story-grid has-lead ${notes ? "one-row" : "two-rows"}` : "story-grid";
  return (
    <ol data-feed-state="ok" data-feed-count={feed.stories.length} className={layout}>
      {feed.stories.map((story, index) => (
        <li key={story.id}>
          <StoryCard story={story} notes={notes?.[story.id]} lead={featureFirst && index === 0} headingLevel={headingLevel} />
        </li>
      ))}
    </ol>
  );
}
