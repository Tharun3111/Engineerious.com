import { notFound } from "next/navigation";

import { getAllPosts, getPost, isVisible } from "@/lib/content/blog";
import { shareCard, SHARE_CARD_SIZE } from "@/lib/share-card";
import { bylineFor } from "@/lib/site";

export const runtime = "nodejs";
export const revalidate = 300;
export const alt = "Engineerious";
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export async function generateStaticParams() {
  const posts = await getAllPosts();
  return posts.map((post) => ({ slug: post.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  // Same gate as the sibling page.tsx — getPost() resolves any slug, draft or
  // published, for /admin's benefit. Without this check an unreviewed post's
  // real title/dek would be servable as a public, indexable social-preview
  // image at a predictable URL before a human ever approved it.
  if (!post || !isVisible(post)) notFound();

  return shareCard({ badge: "Verified writing", kicker: "AI engineering field notes", title: post.title, foot: bylineFor(post.origin).name });
}
