import { AUDIENCES } from "@/lib/explanations";
import { getPapers } from "@/lib/paper-queries";
import { authorLine, rankPapers } from "@/lib/papers";
import { storiesForRole } from "@/lib/reader-feed";
import { getReaderFeed } from "@/lib/reader-feed-queries";
import { ROLES, type RoleSlug } from "@/lib/roles";
import type { RssChannel, RssEntry } from "@/lib/rss";
import { SITE_NAME } from "@/lib/site";
import { getStories } from "@/lib/story-queries";
import { STORY_TOPICS, type StoryTopic } from "@/lib/story-topics";
import type { StoryView } from "@/lib/stories";

const STORIES = 30;

/** A feed never says "nothing new" during an outage: a reader would drop what it had. */
export class FeedUnavailable extends Error {}

type Load = (site: string) => Promise<RssEntry[]>;
export type Feed = RssChannel & { slug: string; load: Load };

function storyEntry(site: string, story: StoryView, note?: string): RssEntry {
  const publishers = [...new Set(story.coverage.map(({ publisher }) => publisher))].join(", ");
  return {
    title: story.title,
    link: `${site}/news/${story.slug}`,
    description: [note ?? story.excerpt, `Reported by ${publishers}.`].filter(Boolean).join(" "),
    date: new Date(story.firstPublishedAt),
    category: "News",
  };
}

const news = (topic?: StoryTopic): Load => async (site) => {
  const { stories, error } = await getStories({ topic, sort: "new", limit: STORIES, keepLastGood: true });
  if (error) throw new FeedUnavailable(error);
  return stories.map((story) => storyEntry(site, story));
};

const forRole = (slug: RoleSlug, audience: (typeof AUDIENCES)[number]): Load => async (site) => {
  const { feed, error } = await getReaderFeed({ keepLastGood: true });
  if (error) throw new FeedUnavailable(error);
  return storiesForRole(feed, slug).map(({ story, notes }) => storyEntry(site, story, notes ? `${audience.label} (AI-generated): ${notes[audience.key]}` : undefined));
};

const papers: Load = async (site) => {
  const { papers: all, error } = await getPapers({ keepLastGood: true });
  if (error) throw new FeedUnavailable(error);
  return rankPapers(all, { period: "week", code: false }).slice(0, STORIES).map((paper) => ({
    title: paper.title,
    link: `${site}/papers/${paper.id}`,
    description: paper.summary ? `AI-generated summary: ${paper.summary.inShort}` : `By ${authorLine(paper.authors) || "authors named on arXiv"}.`,
    date: new Date(paper.listedOn),
    category: "Research",
  }));
};

const channel = (slug: string, name: string, description: string, page: string, load: Load): Feed => ({
  slug, title: `${SITE_NAME}: ${name}`, description, page, self: feedPath(slug), load,
});

export function feedPath(slug: string): string {
  return `/rss/${slug}.xml`;
}

export const FEEDS: readonly Feed[] = [
  channel("news", "AI news", "New AI stories, each with every source we found.", "/news", news()),
  channel("papers", "AI papers", "The AI papers people are voting for this week.", "/papers", papers),
  ...STORY_TOPICS.map(({ slug, label }) => channel(slug, label, `AI news about ${label.toLowerCase()}.`, `/news?topic=${slug}`, news(slug))),
  ...ROLES.map(({ slug, readers, intro, audiences }) =>
    channel(slug, `AI news for ${readers}`, intro, `/for/${slug}`, forRole(slug, AUDIENCES.find(({ key }) => key === audiences[0])!)),
  ),
];

/** For a page's `alternates.types`, so feed readers can find its feed. */
export const feedAlternate = (slug: string) => ({ "application/rss+xml": feedPath(slug) });
