import type { Metadata } from "next";

import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PageHead } from "@/components/PageHead";
import { StatTiles } from "@/components/StatTiles";
import { WritingArchive } from "@/components/WritingArchive";
import { toArchiveRow } from "@/lib/content/archive-filter";
import { getPublishedWritingPosts } from "@/lib/content/blog";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const posts = await getPublishedWritingPosts();
  return {
    title: "Writing",
    description:
      "Engineering notes on AI systems that work past the demo: evaluation, agents, retrieval, and model infrastructure.",
    alternates: { canonical: "/blog" },
    // An empty page is not worth finding.
    ...(posts.length === 0 ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * Every published entry, oldest to newest reversed. The one place
 * on the site that gets a little warmth — title, dek, pillar, read time.
 * Everything else is a row.
 */
export default async function BlogIndexPage() {
  const posts = await getPublishedWritingPosts();

  return (
    <div className="space-y-8">
      <PageHead>
        <h1 className="font-display">
          Longer writing on AI and how to use it well
        </h1>
        <p className="mt-4 max-w-[52ch] text-[18px] leading-7 text-muted">
          A person writes or reviews everything here before it is published. The Daily brief is different: AI writes it,
          and nobody checks it first.
        </p>
      </PageHead>

      <StatTiles posts={posts} />

      <WritingArchive
        rows={posts.map(toArchiveRow)}
        emptyMessage="No entries are published yet. Drafts stay private until their claims, sources and authorship have been reviewed."
      />

      <NewsletterCTA />
    </div>
  );
}
