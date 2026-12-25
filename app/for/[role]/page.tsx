import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NewsletterCTA } from "@/components/NewsletterCTA";
import { RoleToggle } from "@/components/ReaderChoices";
import { StoryFeed } from "@/components/StoryFeed";
import { feedAlternate, feedPath } from "@/lib/feeds";
import { isIndexableRole, notesFor, storiesForRole } from "@/lib/reader-feed";
import { getReaderFeed } from "@/lib/reader-feed-queries";
import { getRole, isRoleSlug, ROLES } from "@/lib/roles";

export const revalidate = 300;
/** Any other address gets a real 404. */
export const dynamicParams = false;

type Props = { params: Promise<{ role: string }> };

export const generateStaticParams = () => ROLES.map(({ slug }) => ({ role: slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { role: slug } = await params;
  if (!isRoleSlug(slug)) return { title: "Page not found", robots: { index: false, follow: false } };
  const { readers, intro } = getRole(slug);
  const { feed, error } = await getReaderFeed({ keepLastGood: true });
  const title = `AI news for ${readers}`;
  const path = `/for/${slug}`;
  return {
    title,
    description: intro,
    alternates: { canonical: path, types: feedAlternate(slug) },
    // An outage must not tell search engines to drop the page.
    ...(error || isIndexableRole(feed, slug) ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title, description: intro, url: path },
    twitter: { card: "summary_large_image", title, description: intro },
  };
}

export default async function RolePage({ params }: Props) {
  const { role: slug } = await params;
  if (!isRoleSlug(slug)) notFound();
  const { readers, intro, audiences, next } = getRole(slug);
  const { feed, error } = await getReaderFeed({ keepLastGood: true });
  const entries = storiesForRole(feed, slug);
  const notes = notesFor(entries, audiences);

  return (
    <div className="space-y-10 py-10 sm:py-14">
      <header>
        <h1 className="font-display text-[30px] font-semibold leading-[1.2] tracking-[-0.035em] sm:text-[40px]">AI news for {readers}</h1>
        <p className="mb-5 mt-3 max-w-[62ch] text-[16px] leading-7 text-muted">{intro}</p>
        <div className="flex flex-wrap items-start gap-4">
          <RoleToggle role={slug} />
          <a href={feedPath(slug)} className="inline-flex min-h-11 items-center text-[14.5px] text-accent underline underline-offset-2">RSS feed</a>
        </div>
      </header>

      <section aria-labelledby="role-stories">
        <h2 id="role-stories" className="font-display text-[20px] font-semibold">Top stories</h2>
        {Object.keys(notes).length > 0 && (
          <p className="mt-2 max-w-[62ch] text-[14.5px] leading-6 text-muted">
            Notes marked AI-generated were written by AI from the reports on each story. No person checked them first.{" "}
            <Link href="/editorial-standards#ai-explanations" className="text-accent underline underline-offset-2">How this works</Link>
          </p>
        )}
        <div className="mt-5">
          <StoryFeed
            feed={{ stories: entries.map(({ story }) => story), hasMore: false, error }}
            notes={notes}
            featureFirst
            headingLevel="h3"
            emptyMessage="No stories yet. New ones appear here after the next news update."
          />
        </div>
      </section>

      <section aria-labelledby="role-next">
        <h2 id="role-next" className="font-display text-[20px] font-semibold">Also useful for {readers}</h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-3">
          {next.map(({ href, label, about }) => (
            <li key={href} className="card card-hover relative p-5">
              <Link href={href} className="text-[16px] font-semibold after:absolute after:inset-0 after:content-[''] hover:text-accent">{label}</Link>
              <p className="mt-2 text-[14.5px] leading-6 text-muted">{about}</p>
            </li>
          ))}
        </ul>
      </section>

      <NewsletterCTA variant="compact" />
    </div>
  );
}
