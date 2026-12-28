import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { ModelCredits } from "@/components/ModelCredits";
import { PageHead } from "@/components/PageHead";
import { RatingRange, ratingScale } from "@/components/RatingRange";
import { compareHref, DEFAULT_QUERY, MAX_COMPARED, modelsHref, readCompared, readQuery, type SearchValues } from "@/lib/model-choose";
import { getModels } from "@/lib/model-queries";
import { bestRating, costPerThousand, formatPrice, formatTokens, labName, TASKS, taskLabel, type ModelView } from "@/lib/models";
import { longDate } from "@/lib/time";

type Props = { searchParams: Promise<SearchValues> };

/** Thousands of combinations of the same facts: useful to share, not to index. */
export const metadata: Metadata = {
  title: "Compare AI models side by side",
  description: "Ratings, prices and limits for up to four AI models, side by side.",
  alternates: { canonical: "/models" },
  robots: { index: false, follow: true },
};

const money = (dollars: number | null) => (dollars === null ? "No list price" : formatPrice(dollars));
const FACTS: { label: string; show: (model: ModelView) => ReactNode }[] = [
  { label: "Per 1,000 questions", show: (model) => money(costPerThousand(model)) },
  { label: "Price in, per million tokens", show: (model) => money(model.priceInput) },
  { label: "Price in when cached, per million tokens", show: (model) => (model.priceCached === null ? "Not listed" : formatPrice(model.priceCached)) },
  { label: "Price out, per million tokens", show: (model) => money(model.priceOutput) },
  { label: "Reads up to", show: (model) => `${formatTokens(model.contextTokens)} tokens` },
  { label: "Writes up to", show: (model) => (model.outputTokens ? `${formatTokens(model.outputTokens)} tokens` : "Not stated") },
  { label: "Understands", show: (model) => model.inputs.join(", ") },
  { label: "You can run it yourself", show: (model) => (model.openWeights ? "Yes, open" : "No") },
  { label: "Thinks before answering", show: (model) => (model.reasoning ? "Yes" : "No") },
  { label: "Can use tools", show: (model) => (model.tools ? "Yes" : "No") },
  { label: "Released", show: (model) => longDate(model.releasedOn) || "Not stated" },
];

const HEAD = "sticky left-0 z-10 w-36 bg-surface p-4 text-left align-top text-[14px] font-medium text-muted sm:w-52";

export default async function ComparePage({ searchParams }: Props) {
  const { models, error } = await getModels();
  const params = await searchParams;
  const { chosen, dropped } = readCompared(params.m, models);
  const { task: need } = readQuery(params);
  const asked = need !== DEFAULT_QUERY.task;
  // What the reader came for leads. The rest keep their usual order.
  const tasks = [...TASKS].sort((a, b) => Number(b.slug === need) - Number(a.slug === need));

  return (
    <div className="space-y-8">
      <PageHead>
      <nav aria-label="Breadcrumb">
        <Link href={modelsHref({ ...DEFAULT_QUERY, task: need })} className="inline-flex min-h-11 items-center text-[14px] text-accent hover:underline">
          {asked ? `Models for ${taskLabel(need).toLowerCase()}` : "All models"}
        </Link>
      </nav>
      <h1 className="font-display">Compare models</h1>
      </PageHead>
      {error ? (
        <p role="alert" data-feed-state="error" className="card p-6">The models could not load. Refresh the page to try again.</p>
      ) : chosen.length < 2 ? (
        <p data-feed-state="empty" className="card p-6 text-muted">
          {chosen.length === 0 ? "No models chosen yet." : `Only ${chosen[0].name} is chosen.`} Tick two to four on the{" "}
          <Link href="/models" className="text-accent underline">models page</Link>, then choose Compare.
        </p>
      ) : (
        <div data-feed-state="ok" className="space-y-12">
          {dropped && <p role="status" className="text-[16px]">You can compare {MAX_COMPARED} at once, so these are the first {MAX_COMPARED} you ticked.</p>}
          {/* Focusable, so the keyboard can scroll it. Positioned, so hidden labels stay inside it. */}
          <div role="region" aria-label="Comparison" tabIndex={0} className="card relative overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-[16px]">
              <thead>
                <tr className="border-b border-rule">
                  <td className={HEAD} />
                  {chosen.map((model) => (
                    <th key={model.slug} scope="col" className="w-52 p-4 text-left align-top">
                      <Link href={`/models/${model.slug}`} className="block max-w-48 text-[18px] font-semibold leading-snug hover:text-accent hover:underline">{model.name}</Link>
                      <span className="text-[14px] font-normal text-muted">{labName(model.lab)}{model.status === "retired" && ", being retired"}</span>
                      {chosen.length > 2 && (
                        <Link href={compareHref(chosen.filter((other) => other !== model).map(({ slug }) => slug), need)} className="flex min-h-11 items-center text-[14px] font-normal text-accent hover:underline">
                          Remove<span className="sr-only"> {model.name}</span>
                        </Link>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {tasks.map((task) => {
                  const ratings = chosen.map((model) => bestRating(model, task.slug));
                  const scale = ratingScale(ratings);
                  return (
                    <tr key={task.slug}>
                      <th scope="row" className={HEAD}>
                        <span className={asked && task.slug === need ? "font-semibold text-fg" : ""}>Rating: {task.label.toLowerCase()}</span>
                        {asked && task.slug === need && <span className="block">What you chose</span>}
                      </th>
                      {ratings.map((rating, index) => (
                        <td key={chosen[index].slug} className="p-4 align-top"><RatingRange rating={rating} scale={scale} /></td>
                      ))}
                    </tr>
                  );
                })}
                {FACTS.map(({ label, show }) => (
                  <tr key={label}>
                    <th scope="row" className={HEAD}>{label}</th>
                    {chosen.map((model) => <td key={model.slug} className="max-w-52 p-4 align-top">{show(model)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ModelCredits ratedOn={chosen.find((model) => model.ratedOn)?.ratedOn ?? null} />
        </div>
      )}
    </div>
  );
}
