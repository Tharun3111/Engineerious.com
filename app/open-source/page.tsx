import type { Metadata } from "next";
import Link from "next/link";

import { NewsletterCTA } from "@/components/NewsletterCTA";
import { getRepos } from "@/lib/repo-queries";
import { isRepoCategory, rankRepos, REPO_CATEGORIES, REPO_RULES, repoCategoryLabel, starGain, type RepoView } from "@/lib/repos";
import { longDate } from "@/lib/time";

const FIRST_ROWS = 24;
const count = new Intl.NumberFormat("en-US");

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

function Growth({ repo }: { repo: RepoView }) {
  const gain = starGain(repo.starHistory);
  if (!gain) return <> since {longDate(repo.createdAt.slice(0, 10))}</>;
  if (gain.stars === 0) return <>, no change in {gain.days} days</>;
  return <>, {gain.stars < 0 ? "−" : "+"}{count.format(Math.abs(gain.stars))} in {gain.days} days</>;
}

export default async function OpenSourcePage({ searchParams }: Props) {
  const { category, all } = await readParams(searchParams);
  const { repos, checkedAt, error } = await getRepos();
  const ranked = rankRepos(repos, category, new Date());
  const shown = all ? ranked : ranked.slice(0, FIRST_ROWS);
  // Fullest first, with the leftovers at the end.
  const used = REPO_CATEGORIES.map(({ slug, label }) => ({ slug, label, size: slug === "other" ? 0 : repos.filter((repo) => repo.category === slug).length }))
    .filter(({ slug, size }) => size > 0 || repos.some((repo) => repo.category === slug))
    .sort((a, b) => b.size - a.size);
  const chip = (slug: string | null, label: string) => (
    <li key={label}>
      <Link href={slug ? `/open-source?for=${slug}` : "/open-source"} aria-current={slug === category ? "true" : undefined} className={`btn btn-sm ${slug === category ? "btn-primary" : "btn-secondary"}`}>{label}</Link>
    </li>
  );

  return (
    <div className="space-y-10 py-10 sm:py-14">
      <header>
        <h1 className="font-display text-[30px] font-semibold leading-[1.2] tracking-[-0.035em] sm:text-[40px]">Open-source AI on the rise</h1>
        <p className="mt-3 max-w-[62ch] text-[16px] leading-7 text-muted">
          Projects gaining attention fast for their size. Pick what you want to do, then open the code.
        </p>
      </header>

      {used.length > 1 && (
        <nav aria-label="Filter projects">
          <ul className="flex flex-wrap gap-2">{[chip(null, "All"), ...used.map(({ slug, label }) => chip(slug, label))]}</ul>
        </nav>
      )}

      <section aria-labelledby="projects-title" data-feed-state={error ? "error" : repos.length === 0 ? "empty" : "ok"}>
        <h2 id="projects-title" className="font-display mb-5 text-[20px] font-semibold">
          {category ? repoCategoryLabel(category) : "All projects"}{ranked.length > 0 && ` (${ranked.length})`}
        </h2>
        {error ? (
          <p role="alert" className="card p-6">The projects could not load. Refresh the page to try again.</p>
        ) : repos.length === 0 ? (
          <p className="card p-6 text-muted">No projects yet. They appear here after the next daily update.</p>
        ) : ranked.length === 0 ? (
          <p className="card p-6 text-muted">Nothing here today. <Link href="/open-source" className="text-accent underline">See all projects</Link>.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((repo) => {
              const [owner, project] = repo.name.split("/");
              return (
                <li key={repo.id} id={`project-${repo.id}`} className="card card-hover scroll-mt-6 target:border-accent relative flex min-w-0 flex-col p-5">
                  <h3 className="break-words text-[18px] font-semibold leading-snug">
                    <a href={repo.url} target="_blank" rel="noopener noreferrer nofollow" className="after:absolute after:inset-0 after:content-['']">
                      {project} <span aria-hidden="true">↗</span>
                    </a>
                  </h3>
                  <p className="break-words text-[14px] text-muted">by {owner}</p>
                  <p className="mb-5 mt-3 line-clamp-4 break-words text-[15px] leading-6">{repo.description}</p>
                  <p className="mt-auto text-[14px] leading-6">
                    <span className="font-mono font-semibold">{count.format(repo.stars)}</span> stars<Growth repo={repo} />
                  </p>
                  <p className="text-[14px] leading-6 text-muted">{[repo.language, repo.license].filter(Boolean).join(" · ")}</p>
                </li>
              );
            })}
          </ul>
        )}
        {shown.length < ranked.length && (
          <Link href={`/open-source?${category ? `for=${category}&` : ""}all=1`} className="btn btn-secondary mt-5">Show all {ranked.length} projects</Link>
        )}
      </section>

      <section aria-labelledby="rules-title" className="max-w-[62ch] text-[15px] leading-7">
        <h2 id="rules-title" className="font-display mb-3 text-[20px] font-semibold">How projects are picked</h2>
        <p>
          Software picks them each day from GitHub. A project needs at least {REPO_RULES.minStars} stars, a recognised licence, a change in the
          last {REPO_RULES.maxQuietDays} days, and to be at least {REPO_RULES.minAgeDays} days old. We leave out hacking, trading and adult projects.
          The order is new stars a week compared with the project&rsquo;s size.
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
