import Link from "next/link";

import type { BlogPost } from "@/lib/content/blog";
import { getPillar } from "@/lib/pillars";

/**
 * A short titled list of posts with an onward link. Used for "Read next" under a
 * post and for the editorial "Start here" picks. Renders nothing when empty, so a
 * site with no picks yet never shows a hollow box.
 */
export function PostList({
  id,
  label,
  posts,
  more,
}: {
  id: string;
  label: string;
  posts: BlogPost[];
  more?: { href: string; label: string };
}) {
  if (posts.length === 0) return null;

  return (
    <section aria-labelledby={id} className="border-t border-rule pt-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={id} className="section-label">{label}</h2>
        {more && (
          <Link href={more.href} className="font-mono text-[12px]">
            {more.label} →
          </Link>
        )}
      </div>
      <ul className="mt-3 divide-y divide-rule">
        {posts.map((post) => (
          <li key={post.slug} className="py-3">
            <Link href={`/blog/${post.slug}`} className="block">
              <span className="block text-[15px] font-semibold leading-snug text-fg">{post.title}</span>
              <span className="mt-1 block text-[13px] leading-6 text-muted">
                {getPillar(post.pillar)?.name ?? "Unfiled"} · {post.readingMinutes} min read
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
