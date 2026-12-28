import type { Metadata } from "next";
import Link from "next/link";

import { NewsletterCTA } from "@/components/NewsletterCTA";
import { HeadCount, PageHead } from "@/components/PageHead";
import { RepoList } from "@/components/RepoList";
import { ScrollToCurrent } from "@/components/ScrollToCurrent";
import { getRepos } from "@/lib/repo-queries";
import { isRepoCategory, rankRepos, REPO_CATEGORIES, REPO_RULES, repoCategoryLabel } from "@/lib/repos";
import { longDate } from "@/lib/time";

const FIRST_ROWS = 23;
const PODIUM = 3;

type Props = { searchParams: Promise<{ for?: string | string[]; all?: string | string[] }> };

async function readParams(searchParams: Props["searchParams"]) {
  const { for: category, all } = await searchParams;
  return { category: isRepoCategory(category) ? category : null, all: all === "1" };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { category } = await readParams(searchParams);
  return {
    title: category ? `Open-source AI: ${repoCategoryLabel(category).toLowerCase()}` : "Open-source AI projects on the rise",
    description: "Open-source AI projects gaining attention fast, sorted by what you would use them for, with licence and star history.",
    alternates: { canonical: category ? `/open-source?for=${category}` : "/open-source" },
  };
}

export default async function OpenSourcePage({ searchParams }: Props) {
  const { category, all } = await readParams(searchParams);
  const { repos, checkedAt, error } = await getRepos();
  const now = new Date();
  const ranked = rankRepos(repos, category, now);
  const shown = all ? ranked : ranked.slice(0, FIRST_ROWS);
  // Fullest first, with the leftovers at the end.
  const used = REPO_CATEGORIES.map(({ slug, label }) => ({ slug, label, size: slug === "other" ? 0 : repos.filter((repo) => repo.category === slug).length }))
    .filter(({ slug, size }) => size > 0 || repos.some((repo) => repo.category === slug))
    .sort((a, b) => b.size - a.size);
  const chip = (slug: string | null, label: string) => (
    <li key={label}>
      <Link href={slug ? `/open-source?for=${slug}` : "/open-source"} aria-current={slug === category ? "true" : undefined} className="chip">{label}</Link>
    </li>
  );

  return (
    <div className="space-y-10">
      <PageHead
        aside={<HeadCount value={ranked.length} label={ranked.length === 1 ? "project" : "projects"} />}
        foot={used.length > 1 && (
          <ScrollToCurrent label="Filter projects" className="chips">
            <ul>{[chip(null, "All"), ...used.map(({ slug, label }) => chip(slug, label))]}</ul>
          </ScrollToCurrent>
        )}
      >
        <h1 className="font-display">Open-source AI on the rise</h1>
        <p className="mt-4 max-w-[58ch] text-pretty text-[18px] leading-7 text-muted">
          Projects gaining attention fast for their size. Pick what you want to do, then open the code.
        </p>
      </PageHead>

      <section aria-labelledby="projects-title" data-feed-state={error ? "error" : repos.length === 0 ? "empty" : "ok"}>
        <h2 id="projects-title" className="font-display text-[24px] sm:text-[30px]">
          {category ? repoCategoryLabel(category) : "All projects"}{ranked.length > 0 && ` (${ranked.length})`}
        </h2>
        <p className="mb-5 mt-2 max-w-[58ch] text-[16px] leading-6 text-muted">
          Ranked by new stars a week for the project&rsquo;s size. Popular does not mean good, safe or ready for production. <a href="#rules-title" className="text-accent underline underline-offset-2">How projects are picked</a>
        </p>
        {error ? (
          <p role="alert" className="card p-6">The projects could not load. Refresh the page to try again.</p>
        ) : repos.length === 0 ? (
          <p className="card p-6 text-muted">No projects yet. They appear here after the next daily update.</p>
        ) : ranked.length === 0 ? (
          <p className="card p-6 text-muted">Nothing here today. <Link href="/open-source" className="text-accent underline">See all projects</Link>.</p>
        ) : (
          <RepoList repos={shown} podium={PODIUM} now={now} />
        )}
        {shown.length < ranked.length && (
          <Link href={`/open-source?${category ? `for=${category}&` : ""}all=1`} className="btn btn-secondary mt-5">Show all {ranked.length} projects</Link>
        )}
      </section>

      <section aria-labelledby="rules-title" className="max-w-[58ch] text-[16px] leading-7">
        <h2 id="rules-title" className="font-display mb-3 text-[21px]">How projects are picked</h2>
        <p>
          Software picks them each day from GitHub. A project needs at least {REPO_RULES.minStars} stars, a recognised licence, a change in the
          last {REPO_RULES.maxQuietDays} days, and to be at least {REPO_RULES.minAgeDays} days old. We leave out hacking, trading and adult projects.
          The order is new stars a week compared with the project&rsquo;s size, which is also what the bars show.
        </p>
        <p className="mt-3 text-muted">
          We have not tested these projects, the descriptions are the authors&rsquo; own, and stars can be bought. Read the code before you run it.
          {checkedAt && ` Last checked ${longDate(checkedAt.slice(0, 10))}.`}
        </p>
      </section>

      <NewsletterCTA variant="compact" />
    </div>
  );
}
