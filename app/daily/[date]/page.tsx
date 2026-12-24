import type { Metadata } from "next";
import Link from "next/link";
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
  const site = env.siteUrl.replace(/\/$/, "");
  const { title, description, publishedAt } = describeIssue({ kind: "automatic", date: edition.date, edition });
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: title,
    description,
    url: `${site}/daily/${edition.date}`,
    datePublished: publishedAt.toISOString(),
    publisher: organizationJsonLd(site),
    inLanguage: "en-US",
    mainEntity: {
      "@type": "ItemList",
      itemListElement: edition.stories.map(({ story }, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: story.title,
        url: `${site}/news/${story.slug}`,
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
    <div className="mx-auto max-w-5xl py-10 sm:py-14">
      <JsonLd data={issue.kind === "reviewed" ? dailyArticleJsonLd(issue.entry) : editionJsonLd(issue.edition)} />
      <JsonLd data={dailyBreadcrumbJsonLd(issue)} />
      <nav aria-label="Breadcrumb" className="mb-7">
        <ol className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.09em] text-muted">
          <li>
            <Link href="/daily" className="inline-flex min-h-11 items-center text-accent hover:underline">
              Daily
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page">{issue.date}</li>
        </ol>
      </nav>
      {issue.kind === "reviewed" ? (
        <DailyBrief brief={issue.entry.brief} shareUrl={shareUrl} />
      ) : (
        <DailyEdition edition={issue.edition} shareUrl={shareUrl} />
      )}
    </div>
  );
}
