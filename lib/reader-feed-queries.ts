import { getExplanation } from "@/lib/explanation-queries";
import type { ReaderFeed } from "@/lib/reader-feed";
import { getTopStories } from "@/lib/story-queries";

/** Enough to reorder for any role or topic, and small enough to send to a phone. */
const FEED_STORIES = 60;

/** The day's top stories with the notes written for each kind of reader. The same for everyone. */
export async function getReaderFeed(options: { keepLastGood?: boolean } = {}): Promise<{ feed: ReaderFeed; error: string | null }> {
  const { entries, error } = await getTopStories({ limit: FEED_STORIES, ...options });
  const withNotes = await Promise.all(
    entries.map(async ({ story, rankWeight }) => {
      const explanation = await getExplanation(story);
      const notes = explanation && { engineers: explanation.engineers, leaders: explanation.leaders, everyone: explanation.everyone };
      return { story, rankWeight, notes };
    }),
  );
  return { feed: { createdAt: new Date().toISOString(), entries: withNotes }, error };
}
