import Link from "next/link";

import { DEFAULT_QUERY, pickModels, rankModels } from "@/lib/model-choose";
import { formatPrice, type ModelView } from "@/lib/models";
import { rankPapers, readPaperQuery, type PaperView } from "@/lib/papers";
import { rankRepos, type RepoView } from "@/lib/repos";

const ROWS = 3;

type Row = { href: string; name: string; fact: string };

function Shortlist({ title, about, rows, more }: { title: string; about: string; rows: Row[]; more: { href: string; label: string } }) {
  return (
    <section aria-label={title} className="card flex flex-col p-6">
      <h3 className="font-display text-[21px] leading-[1.2]">{title}</h3>
      <p className="mt-1.5 text-[14px] leading-5 text-muted">{about}</p>
      <ul className="mb-5 mt-3 divide-y divide-rule">
        {rows.map(({ href, name, fact }) => (
          <li key={href} className="py-3">
            <Link href={href} className="line-clamp-2 text-[16px] font-medium leading-6 [overflow-wrap:anywhere] hover:text-accent hover:underline">{name}</Link>
            <p className="text-[14px] leading-6 text-muted">{fact}</p>
          </li>
        ))}
      </ul>
      <Link href={more.href} className="btn btn-secondary btn-sm mt-auto self-start">{more.label}</Link>
    </section>
  );
}

/** The top of the three lists that are looked things up in. A list with nothing in it is left out. */
export function Shortlists({ models, papers, repos, now }: { models: ModelView[]; papers: PaperView[]; repos: RepoView[]; now: Date }) {
  const lists = [
    {
      title: "Models",
      about: "Good places to start, by votes from people",
      rows: pickModels(rankModels(models, DEFAULT_QUERY)).map(({ title, entry: { model, cost } }) => ({
        href: `/models/${model.slug}`,
        name: model.name,
        fact: `${title}, ${cost === null ? "no list price" : `${formatPrice(cost)} per 1,000 questions`}`,
      })),
      more: { href: "/models", label: "Compare all models" },
    },
    {
      title: "Research",
      about: "Papers people are voting for this week",
      rows: rankPapers(papers, readPaperQuery({})).slice(0, ROWS).map(({ id, title, votes }) => ({
        href: `/papers/${id}`,
        name: title,
        fact: `${votes} ${votes === 1 ? "vote" : "votes"}`,
      })),
      more: { href: "/papers", label: "See all papers" },
    },
    {
      title: "Open source",
      about: "Rising fast for their size. We have not tested them",
      rows: rankRepos(repos, null, now).slice(0, ROWS).map(({ id, name, stars }) => ({
        href: `/open-source#project-${id}`,
        name: name.split("/")[1],
        fact: `${stars.toLocaleString("en-US")} stars`,
      })),
      more: { href: "/open-source", label: "See all projects" },
    },
  ].filter(({ rows }) => rows.length > 0);
  if (lists.length === 0) return null;

  return (
    <section aria-labelledby="shortlists-title">
      <h2 id="shortlists-title" className="font-display text-[24px] leading-[1.15] sm:text-[36px]">Models, research and tools</h2>
      <div className="mt-6 grid gap-5 lg:auto-cols-fr lg:grid-flow-col">
        {lists.map((list) => <Shortlist key={list.title} {...list} />)}
      </div>
    </section>
  );
}
