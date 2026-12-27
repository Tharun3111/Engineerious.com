import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { CoverageTimeline } from "@/components/CoverageTimeline";
import { CutNumber } from "@/components/CutNumber";
import { Explanation } from "@/components/Explanation";
import { JsonLd } from "@/components/JsonLd";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PageHead } from "@/components/PageHead";
import { SaveStory } from "@/components/ReaderChoices";
import { ReportProblem } from "@/components/ReportProblem";
import { ShareActions } from "@/components/ShareActions";
import { StoryFeed } from "@/components/StoryFeed";
import { cutFor } from "@/lib/day-paper";
import { env } from "@/lib/env";
import { getExplanation } from "@/lib/explanation-queries";
import { getPaper } from "@/lib/paper-queries";
import { paperIdFromUrl } from "@/lib/papers";
import { SITE_NAME } from "@/lib/site";
import { getStories, getStory } from "@/lib/story-queries";
import { isStoryTopic, storyTopicLabel } from "@/lib/story-topics";
import type { StoryView } from "@/lib/stories";
import { longDate } from "@/lib/time";

const RELATED = 3;

type Props = { params: Promise<{ slug: string }> };

const loadStory = cache(getStory);

function describe(story: StoryView): string {
  const reports = `${story.coverage.length} ${story.coverage.length === 1 ? "report" : "reports"}`;
  return story.excerpt ?? `${reports} on this story, gathered in one place.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { story, error } = await loadStory((await params).slug);
  // An outage must not tell search engines to drop a page that still exists.
  if (error) return { title: "AI news" };
  if (!story) return { title: "Story not found", robots: { index: false, follow: false } };
  const path = `/news/${story.slug}`;
  return {
    title: story.title,
    description: describe(story),
    alternates: { canonical: path },
    // A single link is too thin for search engines; readers can still open it.
    robots: { index: story.publisherCount > 1, follow: true },
    openGraph: { type: "article", title: story.title, description: describe(story), url: path, publishedTime: story.firstPublishedAt },
    twitter: { card: "summary_large_image", title: story.title, description: describe(story) },
  };
}

export function storyJsonLd(story: StoryView, siteUrl: string) {
  const site = siteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE_NAME, item: site },
      { "@type": "ListItem", position: 2, name: "AI news", item: `${site}/news` },
      { "@type": "ListItem", position: 3, name: story.title, item: `${site}/news/${story.slug}` },
    ],
  };
}

export default async function StoryPage({ params }: Props) {
  const { story, error } = await loadStory((await params).slug);
  if (error) {
    return (
      <div data-feed-state="error" role="alert" className="py-16">
        <h1 className="font-display text-[24px]">This story could not load</h1>
        <p className="mt-3 text-muted">
          Refresh the page, or go back to <Link href="/news" className="text-accent underline">AI news</Link>.
        </p>
      </div>
    );
  }
  if (!story) notFound();

  const topic = story.topics.find(isStoryTopic);
  const [more, explanation] = await Promise.all([getStories({ topic, limit: RELATED + 1 }), getExplanation(story)]);
  const paperId = story.coverage.map(({ url }) => paperIdFromUrl(url)).find((id) => id !== null);
  const research = paperId ? (await getPaper(paperId)).paper : null;
  const related = more.stories.filter((other) => other.id !== story.id).slice(0, RELATED);
  const several = story.coverage.length > 1;
  const { paper, inside } = cutFor([story]);

  return (
    <article data-feed-state="ok">
      <JsonLd data={storyJsonLd(story, env.siteUrl)} />
      <PageHead topic={paper} aside={<CutNumber value={Number(story.firstPublishedAt.slice(8, 10))} inside={inside} />}>
        <nav aria-label="Breadcrumb">
          <Link href="/news" className="inline-flex min-h-11 items-center text-[16px] text-accent">All AI news</Link>
        </nav>
        <h1 className="long font-display mt-2">{story.title}</h1>
        <p className="mt-4 text-[16px] font-medium">
          <time dateTime={story.firstPublishedAt}>{longDate(story.firstPublishedAt)}</time>, {several ? `${story.coverage.length} reports` : "1 report"}
        </p>
        <div className="mt-6 flex flex-wrap items-start gap-3">
          <a href={story.lead.url} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-primary">
            Read it on {story.lead.publisher}
          </a>
          <SaveStory story={{ slug: story.slug, title: story.title }} />
        </div>
        {story.topics.length > 0 && (
          <ul aria-label="Topics" className="mt-5 flex flex-wrap gap-x-5">
            {story.topics.filter(isStoryTopic).map((slug) => (
              <li key={slug}>
                <Link href={`/news?topic=${slug}`} className="inline-flex min-h-11 items-center text-[16px] font-medium text-accent">
                  {storyTopicLabel(slug)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PageHead>

      {/* The explanation covers the same ground, from every report. */}
      {story.excerpt && !explanation && (
        <figure className="mt-10 max-w-[46rem]">
          <blockquote cite={story.lead.url} className="text-[21px] leading-8">
            {story.excerpt}
          </blockquote>
          <figcaption className="mt-2 text-[14px] text-muted">Excerpt from {story.lead.publisher}</figcaption>
        </figure>
      )}

      {explanation && <Explanation explanation={explanation} />}

      {research && (
        <p className="mt-8 max-w-[46rem] text-[16px] leading-7">
          <Link href={`/papers/${research.id}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
            {research.summary ? "Read the paper in plain words" : "See the paper behind this story"}
          </Link>
        </p>
      )}

      <section aria-labelledby="coverage-title" className="mt-12 max-w-[46rem]">
        <h2 id="coverage-title" className="font-display text-[21px]">
          {several ? "Who reported it, in order" : "Source"}
        </h2>
        <p className="mb-6 mt-2 max-w-[58ch] text-[14px] leading-6 text-muted">
          {several
            ? "Grouped automatically by headline. Times are when each report was published, unless marked otherwise."
            : "We have found one report so far. Others will be added here as they appear."}
        </p>
        <CoverageTimeline story={story} />
      </section>

      <section aria-label="Share" className="mt-12 max-w-[46rem]">
        <ShareActions title={story.title} text={describe(story)} url={`${env.siteUrl.replace(/\/$/, "")}/news/${story.slug}`} />
      </section>

      <div className="mt-10 max-w-[46rem]">
        <ReportProblem about={{ storyId: story.id }} />
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="mt-14">
          <h2 id="related-title" className="font-display mb-5 text-[21px]">
            {topic ? `More on ${storyTopicLabel(topic)!.toLowerCase()}` : "More AI news"}
          </h2>
          <StoryFeed feed={{ ...more, stories: related }} emptyMessage="" headingLevel="h3" />
        </section>
      )}

      <div className="mt-14">
        <NewsletterCTA variant="compact" />
      </div>
    </article>
  );
}
