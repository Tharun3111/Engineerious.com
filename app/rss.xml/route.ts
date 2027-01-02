import { getPublishedWritingPosts } from "@/lib/content/blog";
import { getIssueArchive } from "@/lib/daily-issues";
import { env } from "@/lib/env";
import { buildRssXml, rssResponse, type RssEntry } from "@/lib/rss";

export const runtime = "nodejs";
export const revalidate = 900;

/**
 * Verified Writing and one Daily issue per date. Automatic ones say so; drafts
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
      category: "Writing",
    })),
    ...daily.issues.map((issue) => ({
      title: issue.title,
      link: `${site}/daily/${issue.date}`,
      description:
        issue.kind === "reviewed"
          ? `${issue.description} Editor's take: ${issue.brief.myTake}`
          : issue.kind === "written"
            ? `Written by AI, not checked by a person. ${issue.description}`
            : `Automatic edition. Top stories: ${issue.description}`,
      date: issue.publishedAt,
      category: "Daily",
    })),
  ];

  return rssResponse(buildRssXml(site, entries));
}
