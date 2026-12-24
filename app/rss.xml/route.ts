import { getPublishedWritingPosts } from "@/lib/content/blog";
import { getIssueArchive } from "@/lib/daily-issues";
import { env } from "@/lib/env";

export const runtime = "nodejs";
export const revalidate = 900;

export type RssEntry = {
  title: string;
  link: string;
  description: string;
  date: Date;
  category: "Daily" | "Writing";
};

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildRssXml(site: string, sourceEntries: readonly RssEntry[]): string {
  const entries = sourceEntries
    .filter((entry) => !Number.isNaN(entry.date.getTime()))
    .toSorted((a, b) => b.date.getTime() - a.date.getTime());
  const lastBuildDate = entries[0]?.date.toUTCString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Engineerious</title>
    <link>${escapeXml(site)}</link>
    <description>The day in AI, explained, plus engineering field notes from Engineerious. Automatic editions are labelled.</description>
    <language>en-US</language>${lastBuildDate ? `
    <lastBuildDate>${lastBuildDate}</lastBuildDate>` : ""}
    <atom:link href="${escapeXml(`${site}/rss.xml`)}" rel="self" type="application/rss+xml" />
${entries
  .map(
    (entry) => `    <item>
      <title>${escapeXml(entry.title)}</title>
      <link>${escapeXml(entry.link)}</link>
      <guid isPermaLink="true">${escapeXml(entry.link)}</guid>
      <category>${entry.category}</category>
      <description>${escapeXml(entry.description)}</description>
      <pubDate>${entry.date.toUTCString()}</pubDate>
    </item>`,
  )
  .join("\n")}
  </channel>
</rss>`;
}

/**
 * Verified Writing and one Daily issue per date. Automatic editions say so; drafts
 * never enter this feed.
 */
export async function GET() {
  const site = env.siteUrl.replace(/\/$/, "");
  const [posts, daily] = await Promise.all([
    getPublishedWritingPosts(),
    getIssueArchive(),
  ]);

  const entries: RssEntry[] = [
    ...posts.map((post) => ({
      title: post.title,
      link: `${site}/blog/${post.slug}`,
      description: post.dek,
      date: post.date,
      category: "Writing" as const,
    })),
    ...daily.issues.map((issue) => ({
      title: issue.title,
      link: `${site}/daily/${issue.date}`,
      description:
        issue.kind === "reviewed"
          ? `${issue.description} Editor's take: ${issue.brief.myTake}`
          : `Automatic edition. Top stories: ${issue.description}`,
      date: issue.publishedAt,
      category: "Daily" as const,
    })),
  ];

  return new Response(buildRssXml(site, entries), {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=0, s-maxage=900, stale-while-revalidate=3600",
    },
  });
}
