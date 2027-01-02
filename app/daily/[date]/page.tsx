import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DailyBrief } from "@/components/DailyBrief";
import { DailyEdition } from "@/components/DailyEdition";
import { JsonLd } from "@/components/JsonLd";
import { dailyDateSchema } from "@/lib/daily-brief";
import { describeIssue, getIssue, type DailyIssue } from "@/lib/daily-issues";
import { publicDailyRobots, type PublicDailyBrief } from "@/lib/daily-queries";
import { env } from "@/lib/env";
import type { Edition } from "@/lib/explanation-queries";
import { organizationJsonLd, SITE_NAME } from "@/lib/site";

export const revalidate = 300;

type Props = { params: Promise<{ date: string }> };

export function dailyArticleJsonLd(entry: PublicDailyBrief) {
  const site = env.siteUrl.replace(/\/$/, "");
  const url = `${site}/daily/${entry.date}`;
  const publishedAt = entry.publishedAt.toISOString();

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: entry.brief.title,
    description: entry.brief.summary,
    datePublished: publishedAt,
    dateModified: publishedAt,
    image: `${url}/opengraph-image`,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    author: organizationJsonLd(site),
    publisher: organizationJsonLd(site),
    isAccessibleForFree: true,
    inLanguage: "en-US",
  };
}

/** A list of links to stories, not an article: nobody at the site wrote it. */
export function editionJsonLd(edition: Edition) {
  return listJsonLd(
    { kind: "automatic", date: edition.date, edition },
    edition.stories.map(({ story }) => ({ name: story.title, path: `/news/${story.slug}` })),
  );
}

/** Only a brief with a named reviewer is offered to search engines as this site's article. */
function issueJsonLd(issue: DailyIssue) {
  if (issue.kind === "automatic") return editionJsonLd(issue.edition);
  if (issue.kind === "reviewed") return dailyArticleJsonLd(issue.entry);
  return listJsonLd(
    issue,
    issue.entry.brief.stories.map((story) => ({ name: story.headline, path: `/daily/${issue.date}#${story.id}` })),
  );
}

function listJsonLd(issue: DailyIssue, entries: { name: string; path: string }[]) {
  const site = env.siteUrl.replace(/\/$/, "");
  const { title, description, publishedAt } = describeIssue(issue);
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: title,
    description,
    url: `${site}/daily/${issue.date}`,
    datePublished: publishedAt.toISOString(),
    publisher: organizationJsonLd(site),
    inLanguage: "en-US",
    mainEntity: {
      "@type": "ItemList",
      itemListElement: entries.map(({ name, path }, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name,
        url: `${site}${path}`,
      })),
    },
  };
}

export function dailyBreadcrumbJsonLd(entry: { date: string }) {
  const site = env.siteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Engineerious", item: site },
      { "@type": "ListItem", position: 2, name: "Daily", item: `${site}/daily` },
      {
        "@type": "ListItem",
        position: 3,
        name: entry.date,
        item: `${site}/daily/${entry.date}`,
      },
    ],
  };
}

async function loadIssue(date: string): Promise<DailyIssue> {
  if (!dailyDateSchema.safeParse(date).success) notFound();
  const { issue, error } = await getIssue(date);
  if (issue) return issue;
  if (error) throw new Error("The requested Daily issue could not be loaded safely.");
  notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const issue = describeIssue(await loadIssue((await params).date));
  const path = `/daily/${issue.date}`;
  return {
    title: issue.title,
    description: issue.description,
    alternates: { canonical: path },
    robots: publicDailyRobots(issue.indexable),
    authors: [{ name: SITE_NAME }],
    openGraph: {
      type: "article",
      title: issue.title,
      description: issue.description,
      publishedTime: issue.publishedAt.toISOString(),
      url: path,
      authors: [SITE_NAME],
      images: [{ url: `${path}/opengraph-image`, width: 1200, height: 630, alt: `Engineerious Daily for ${issue.date}` }],
    },
    twitter: {
      card: "summary_large_image",
      title: issue.title,
      description: issue.description,
      images: [`${path}/opengraph-image`],
    },
  };
}

export default async function DailyDatePage({ params }: Props) {
  const issue = await loadIssue((await params).date);
  const shareUrl = `${env.siteUrl.replace(/\/$/, "")}/daily/${issue.date}`;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,46rem)_minmax(0,1fr)] lg:gap-x-20">
      <JsonLd data={issueJsonLd(issue)} />
      <JsonLd data={dailyBreadcrumbJsonLd(issue)} />
      {issue.kind !== "automatic" ? (
        <DailyBrief entry={issue.entry} shareUrl={shareUrl} back />
      ) : (
        <DailyEdition edition={issue.edition} shareUrl={shareUrl} back />
      )}
    </div>
  );
}
