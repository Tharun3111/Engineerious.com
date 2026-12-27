import type { Metadata } from "next";
import Link from "next/link";

import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PageHead } from "@/components/PageHead";
import { FollowTopic } from "@/components/ReaderChoices";
import { ScrollToCurrent } from "@/components/ScrollToCurrent";
import { StoryFeed } from "@/components/StoryFeed";
import { feedAlternate, feedPath } from "@/lib/feeds";
import { getStories, type StorySort } from "@/lib/story-queries";
import { isStoryTopic, STORY_TOPICS, storyTopicLabel, type StoryTopic } from "@/lib/story-topics";

/** One feature card plus full rows of three, or full rows only. */
const PAGE_SIZE: Record<StorySort, number> = { hot: 25, new: 24 };
const MAX_PAGE = 20;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function readParams(params: Awaited<SearchParams>) {
  const topic: StoryTopic | undefined = isStoryTopic(params.topic) ? params.topic : undefined;
  const sort: StorySort = params.sort === "new" ? "new" : "hot";
  const page = typeof params.page === "string" && /^\d{1,3}$/.test(params.page) ? Number(params.page) : 1;
  return { topic, sort, page: Math.min(Math.max(page, 1), MAX_PAGE) };
}

function newsHref({ topic, sort, page = 1 }: { topic?: StoryTopic; sort: StorySort; page?: number }): string {
  const query = new URLSearchParams();
  if (topic) query.set("topic", topic);
  if (sort === "new") query.set("sort", sort);
  if (page > 1) query.set("page", String(page));
  return query.size > 0 ? `/news?${query}` : "/news";
}

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { topic, sort, page } = readParams(await searchParams);
  const label = topic && storyTopicLabel(topic);
  return {
    title: label ? `${label}: AI news` : "AI news",
    description: "AI news grouped by story, with every source in one place.",
    alternates: { canonical: topic ? newsHref({ topic, sort: "hot" }) : "/news", types: feedAlternate(topic ?? "news") },
    // Sorted and later pages repeat the same stories in another order.
    ...(sort === "new" || page > 1 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function NewsPage({ searchParams }: { searchParams: SearchParams }) {
  const { topic, sort, page } = readParams(await searchParams);
  const feed = await getStories({ topic, sort, limit: PAGE_SIZE[sort], offset: (page - 1) * PAGE_SIZE[sort] });
  const label = topic && storyTopicLabel(topic);

  return (
    <div className="space-y-8">
      <PageHead topic={topic}>
        <h1 className="font-display">AI news</h1>
        <p className="mt-4 max-w-[58ch] text-[18px] leading-7 text-muted">
          Each story appears once. Open it to see who reported it first and every source we found.
        </p>
      </PageHead>

      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <ScrollToCurrent label="Topics" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:overflow-visible sm:px-0">
          <ul className="flex gap-2 sm:flex-wrap">
            <li className="shrink-0">
              <Link href={newsHref({ sort })} aria-current={topic ? undefined : "true"} className="chip">
                All
              </Link>
            </li>
            {STORY_TOPICS.map((item) => (
              <li key={item.slug} className="shrink-0">
                <Link
                  href={newsHref({ topic: item.slug, sort })}
                  aria-current={item.slug === topic ? "true" : undefined}
                  data-topic={item.slug}
                  className="chip"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </ScrollToCurrent>
        <nav aria-label="Sort" className="flex shrink-0 gap-4 text-[14px]">
          {(["hot", "new"] as const).map((option) => (
            <Link
              key={option}
              href={newsHref({ topic, sort: option })}
              aria-current={option === sort ? "true" : undefined}
              className={`inline-flex min-h-11 items-center ${option === sort ? "font-semibold text-fg underline decoration-accent decoration-2 underline-offset-8" : "text-muted hover:text-fg"}`}
            >
              {option === "hot" ? "Top" : "Newest"}
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        {topic && <FollowTopic key={topic} topic={topic} />}
        <a href={feedPath(topic ?? "news")} className="inline-flex min-h-11 items-center text-[14px] text-accent underline underline-offset-2">
          {label ? `RSS feed for ${label}` : "RSS feed"}
        </a>
      </div>

      <StoryFeed
        feed={feed}
        featureFirst={page === 1 && sort === "hot"}
        emptyMessage={
          page > 1
            ? "There are no more stories. Go back to see the latest."
            : label
              ? `No stories about ${label.toLowerCase()} in the last 30 days. Choose All to see everything.`
              : "No stories yet. New ones appear here after the next news update."
        }
      />

      {(page > 1 || feed.hasMore) && (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link href={newsHref({ topic, sort, page: page - 1 })} className="btn btn-secondary">
              Previous
            </Link>
          ) : (
            <span />
          )}
          {feed.hasMore && page < MAX_PAGE && (
            <Link href={newsHref({ topic, sort, page: page + 1 })} className="btn btn-secondary">
              More stories
            </Link>
          )}
        </nav>
      )}

      <NewsletterCTA variant="compact" />
    </div>
  );
}
