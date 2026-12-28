import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ModelChanges } from "@/components/ModelChanges";
import { ModelCredits } from "@/components/ModelCredits";
import { ModelFilters } from "@/components/ModelFilters";
import { ModelRows } from "@/components/ModelRows";
import { HeadCount, PageHead } from "@/components/PageHead";
import { PodiumCard } from "@/components/Podium";
import { ratingScale } from "@/components/RatingRange";
import { DEFAULT_QUERY, isUntidy, modelsHref, pickModels, rankModels, readQuery, type SearchValues } from "@/lib/model-choose";
import { getModels, recentChanges } from "@/lib/model-queries";
import { formatPrice, labName, taskLabel } from "@/lib/models";

const FIRST_ROWS = 25;
const CHANGES = 6;

type Props = { searchParams: Promise<SearchValues> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const query = readQuery(await searchParams);
  const plain = modelsHref(query) === modelsHref({ ...DEFAULT_QUERY, task: query.task });
  return {
    title: query.task === "overall" ? "Compare AI models: ratings, prices and limits" : `Best AI models for ${taskLabel(query.task).toLowerCase()}`,
    description: "Find an AI model by task, budget and openness. See ratings with their error range, real prices and what changed.",
    alternates: { canonical: modelsHref({ ...DEFAULT_QUERY, task: query.task }) },
    // Narrower filters repeat the same models.
    ...(plain ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function ModelsPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = readQuery(params);
  // The form sends every choice, even the ones nobody made. One answer keeps one address.
  if (isUntidy(params)) redirect(modelsHref(query));
  const { models, error } = await getModels();
  const ranked = rankModels(models, query);
  const shown = query.all ? ranked : ranked.slice(0, FIRST_ROWS);
  const picks = pickModels(ranked);
  const scale = ratingScale(shown.map(({ rating }) => rating));
  const news = recentChanges(models, CHANGES);
  const ratedOn = models.find((model) => model.ratedOn)?.ratedOn ?? null;

  return (
    <div className="space-y-12">
      <PageHead
        aside={<HeadCount value={ranked.length} label={ranked.length === 1 ? "model" : "models"} />}
        foot={<ModelFilters query={query} />}
      >
        <h1 className="font-display">Which AI model should you use?</h1>
        <p className="mt-4 max-w-[58ch] text-pretty text-[18px] leading-7 text-muted">
          Say what you need. We compare what people prefer, what each model costs, and whether you can run it yourself.
        </p>
        <Link href="/models/cost" className="mt-2 inline-flex min-h-11 items-center text-[16px] font-semibold text-accent underline underline-offset-4">Work out your monthly cost</Link>
      </PageHead>

      {picks.length > 0 && (
        <section aria-labelledby="picks-title">
          <h2 id="picks-title" className="font-display mb-5 text-[24px] sm:text-[30px]">
            {query.task === "overall" ? "Good places to start" : `Good places to start for ${taskLabel(query.task).toLowerCase()}`}
          </h2>
          <ul className="podium">
            {picks.map(({ title, reason, entry: { model, rating, cost } }) => (
              <PodiumCard key={title} label={title} note={labName(model.lab)} number={rating.rating} unit={`Rating, likely ${rating.lower} to ${rating.upper}`}>
                <h3 className="font-display text-[21px] leading-[1.2] sm:text-[24px]">
                  <Link href={`/models/${model.slug}`} className="after:absolute after:inset-0 after:content-['']">{model.name}</Link>
                </h3>
                <p className="mb-5 mt-3 text-[16px] leading-6">{reason}</p>
                <p className="mt-auto text-[14px] text-muted">
                  {cost === null ? "No list price" : <><span className="font-semibold text-fg">{formatPrice(cost)}</span> per 1,000 questions</>}
                </p>
              </PodiumCard>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="list-title" data-feed-state={error ? "error" : models.length === 0 ? "empty" : "ok"}>
        <h2 id="list-title" className="font-display mb-5 text-[24px] sm:text-[30px]">
          {ranked.length > 0 ? `${ranked.length} ${ranked.length === 1 ? "model" : "models"}` : "Models"}
        </h2>
        {error ? (
          <p role="alert" className="card p-6">The models could not load. Refresh the page to try again.</p>
        ) : models.length === 0 ? (
          <p className="card p-6 text-muted">No models yet. They appear here after the next daily update.</p>
        ) : ranked.length === 0 ? (
          <p className="card p-6 text-muted">
            No model fits all of that. Raise the budget or choose any lab, or <Link href="/models" className="text-accent underline">start again</Link>.
          </p>
        ) : (
          <form action="/models/compare" method="get" aria-label="Compare models">
            {query.task !== DEFAULT_QUERY.task && <input type="hidden" name="task" value={query.task} />}
            <div className="sticky top-16 z-10 mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 bg-bg py-3">
              <button type="submit" className="btn btn-secondary">Compare ticked models</button>
              <p className="text-[14px] text-muted">Tick two to four. Cost is for 1,000 questions of about 750 words with 375-word answers, at list price.</p>
            </div>
            <ModelRows entries={shown} scale={scale} />
          </form>
        )}
        {shown.length < ranked.length && (
          <Link href={modelsHref({ ...query, all: true })} className="btn btn-secondary mt-5">Show all {ranked.length} models</Link>
        )}
      </section>

      {news.length > 0 && (
        <section aria-labelledby="changes-title" className="max-w-[46rem]">
          <h2 id="changes-title" className="font-display mb-4 text-[24px] sm:text-[30px]">What changed</h2>
          <ModelChanges news={news} named />
        </section>
      )}

      {models.length > 0 && <ModelCredits ratedOn={ratedOn} />}
    </div>
  );
}
