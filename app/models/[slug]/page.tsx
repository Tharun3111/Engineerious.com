import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";

import { JsonLd } from "@/components/JsonLd";
import { ModelChanges } from "@/components/ModelChanges";
import { ModelCredits } from "@/components/ModelCredits";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PageHead } from "@/components/PageHead";
import { RatingRange, ratingScale } from "@/components/RatingRange";
import { StoryFeed } from "@/components/StoryFeed";
import { env } from "@/lib/env";
import { closestRivals, compareHref } from "@/lib/model-choose";
import { getModel, isIndexableModel } from "@/lib/model-queries";
import { bestRating, costPerThousand, formatPrice, formatTokens, labName, TASKS, type ModelView, type Task } from "@/lib/models";
import { SITE_NAME } from "@/lib/site";
import { getStories } from "@/lib/story-queries";
import { longDate } from "@/lib/time";

const RIVALS = 3;
const NEWS = 3;
/** As many as getStories returns at once. */
const NEWS_SEARCHED = 100;

type Props = { params: Promise<{ slug: string }> };

const loadModel = cache(getModel);

function describe(model: ModelView): string {
  const cost = costPerThousand(model);
  const rating = bestRating(model, "overall");
  return [
    `${model.name} by ${labName(model.lab)}:`,
    rating ? `rated ${rating.rating} by people comparing answers,` : "not rated yet,",
    cost === null ? "with no list price." : `${formatPrice(cost)} per 1,000 questions.`,
    "See limits, changes and close rivals.",
  ].join(" ");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { model, error } = await loadModel((await params).slug);
  // An outage must not tell search engines to drop a page that still exists.
  if (error) return { title: "AI models" };
  if (!model) return { title: "Model not found", robots: { index: false, follow: false } };
  const title = `${model.name}: price, rating and limits`;
  const path = `/models/${model.slug}`;
  return {
    title,
    description: describe(model),
    alternates: { canonical: path },
    robots: { index: isIndexableModel(model), follow: true },
    openGraph: { type: "website", title, description: describe(model), url: path },
    twitter: { card: "summary_large_image", title, description: describe(model) },
  };
}

export function modelJsonLd(model: ModelView, siteUrl: string) {
  const site = siteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE_NAME, item: site },
      { "@type": "ListItem", position: 2, name: "AI models", item: `${site}/models` },
      { "@type": "ListItem", position: 3, name: model.name, item: `${site}/models/${model.slug}` },
    ],
  };
}

/** "GPT-5" must not match a headline about GPT-5.5. */
export function mentions(title: string, name: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[\s-]+/g, " ");
  const at = ` ${plain(title)} `.indexOf(` ${plain(name)}`);
  return at >= 0 && !/^(\.\d|[a-z0-9])/.test(` ${plain(title)} `.slice(at + plain(name).length + 1));
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-surface p-5">
      <dt className="text-[14px] text-muted">{label}</dt>
      <dd className="mt-1 text-[18px] font-semibold leading-snug">{children}</dd>
    </div>
  );
}

const H2 = "font-display mb-5 text-[21px]";

export default async function ModelPage({ params }: Props) {
  const { model, models, error } = await loadModel((await params).slug);
  if (error) {
    return (
      <div data-feed-state="error" role="alert" className="py-16">
        <h1 className="font-display text-[24px]">This model could not load</h1>
        <p className="mt-3 text-muted">
          Refresh the page, or go back to <Link href="/models" className="text-accent underline">all models</Link>.
        </p>
      </div>
    );
  }
  if (!model) notFound();

  const latest = await getStories({ sort: "new", limit: NEWS_SEARCHED });
  const stories = latest.stories.filter((story) => mentions(story.title, model.name)).slice(0, NEWS);
  const cost = costPerThousand(model);
  const rivals = closestRivals(model, models, RIVALS);
  // Against every model still sold, so a bar's place shows where this one stands.
  const scaleFor = (task: Task) =>
    ratingScale([model, ...models.filter((other) => other.status !== "retired")].map((other) => bestRating(other, task)));
  const rated = TASKS.flatMap((task) => {
    const rating = bestRating(model, task.slug);
    return rating ? [{ task, rating, scale: scaleFor(task.slug) }] : [];
  });
  const settings = model.ratings.overall ?? [];
  // Closer in, for telling apart things that are nearly the same.
  const near = ratingScale([...settings, ...model.ratingHistory, ...rivals.map((rival) => bestRating(rival, "overall"))]);

  return (
    <article data-feed-state="ok" className="space-y-12">
      <JsonLd data={modelJsonLd(model, env.siteUrl)} />
      <PageHead>
        <nav aria-label="Breadcrumb">
          <Link href="/models" className="inline-flex min-h-11 items-center text-[14px] text-accent hover:underline">All models</Link>
        </nav>
        <h1 className="font-display mt-2">{model.name}</h1>
        <p className="mt-3 text-[16px] text-muted">
          By {labName(model.lab)}{model.releasedOn && `, released ${longDate(model.releasedOn)}`}
        </p>
        {model.status !== "current" && (
          <p className="mt-4 text-[16px] font-medium">
            {model.status === "retired" ? "The lab is retiring this model. Choose a newer one for new work." : "This is a preview. It may change or be withdrawn."}
          </p>
        )}
        {model.description && <p className="mt-4 max-w-[58ch] text-[18px] leading-8">{model.description}</p>}
      </PageHead>

      <section aria-labelledby="facts-title">
        <h2 id="facts-title" className={H2}>Cost and limits</h2>
        <dl className="grid gap-px overflow-hidden rounded-[5px] border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-3">
          <Fact label="1,000 questions cost about">{cost === null ? "No list price" : formatPrice(cost)}</Fact>
          <Fact label="Price per million tokens">
            {model.priceInput === null || model.priceOutput === null ? "No list price" : `${formatPrice(model.priceInput)} in, ${formatPrice(model.priceOutput)} out`}
          </Fact>
          <Fact label="Reads up to">{formatTokens(model.contextTokens)} tokens</Fact>
          <Fact label="Can you run it yourself?">{model.openWeights ? "Yes, it is open" : "No, only through a service"}</Fact>
          <Fact label="Understands">{model.inputs.join(", ")}</Fact>
          <Fact label="Thinks and uses tools">
            {model.reasoning && model.tools ? "Both" : model.reasoning ? "Thinks, no tools" : model.tools ? "Tools, no thinking" : "Neither"}
          </Fact>
        </dl>
        {model.longPromptsCostMore && <p className="mt-3 text-[14px] text-muted">Very long prompts cost more than this.</p>}
        {cost !== null && model.status !== "retired" && (
          <Link href={`/models/cost#${model.slug}`} className="btn btn-secondary mt-5">Work out your monthly cost</Link>
        )}
      </section>

      <section aria-labelledby="ratings-title" className="max-w-[46rem]">
        <h2 id="ratings-title" className={H2}>What people think of its answers</h2>
        {rated.length === 0 ? (
          <p className="text-muted">Not rated. We have no Arena rating under this exact name, and we do not guess.</p>
        ) : (
          <>
          <p className="mb-6 text-[16px] leading-7 text-muted">Each bar runs from the lowest to the highest rated model for that task.</p>
          <dl className="space-y-6">
            {rated.map(({ task, rating, scale }) => (
              <div key={task.slug} className="grid gap-2 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <dt className="text-[16px]">
                  {task.label}
                  <span className="block text-[14px] text-muted">{rating.votes.toLocaleString("en-US")} votes{rating.setting && `, ${rating.setting}`}</span>
                </dt>
                <dd><RatingRange rating={rating} scale={scale} /></dd>
              </div>
            ))}
          </dl>
          </>
        )}
        {settings.length > 1 && (
          <>
            <h3 className="mb-4 mt-10 text-[18px] font-semibold">The same model at other settings</h3>
            <dl className="space-y-6">
              {settings.slice(1).map((rating) => (
                <div key={rating.setting} className="grid gap-2 sm:grid-cols-[14rem_1fr] sm:gap-6">
                  <dt className="text-[16px]">{rating.setting ?? "Setting not named"}</dt>
                  <dd><RatingRange rating={rating} scale={near} /></dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {model.ratingHistory.length > 1 && (
          <>
            <h3 className="mb-4 mt-10 text-[18px] font-semibold">Rating over time</h3>
            <dl className="space-y-6">
              {model.ratingHistory.map((point) => (
                <div key={point.date} className="grid gap-2 sm:grid-cols-[14rem_1fr] sm:gap-6">
                  <dt className="text-[16px]"><time dateTime={point.date}>{longDate(point.date)}</time></dt>
                  <dd><RatingRange rating={point} scale={near} /></dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>

      {rivals.length > 0 && (
        <section aria-labelledby="rivals-title" className="max-w-[46rem]">
          <h2 id="rivals-title" className={H2}>Closest rivals</h2>
          <ul className="divide-y divide-rule border-y border-rule">
            {rivals.map((rival) => (
              <li key={rival.slug} className="grid gap-3 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <div>
                  <Link href={`/models/${rival.slug}`} className="text-[16px] font-semibold hover:text-accent hover:underline">{rival.name}</Link>
                  <p className="text-[14px] text-muted">{labName(rival.lab)}</p>
                </div>
                <RatingRange rating={bestRating(rival, "overall")} scale={near} />
              </li>
            ))}
          </ul>
          <Link href={compareHref([model, ...rivals].map(({ slug }) => slug))} className="btn btn-secondary mt-5">Compare them side by side</Link>
        </section>
      )}

      {model.changes.length > 0 && (
        <section aria-labelledby="changes-title" className="max-w-[46rem]">
          <h2 id="changes-title" className={H2}>What changed</h2>
          <ModelChanges news={model.changes.map((change) => ({ model, change }))} />
        </section>
      )}

      {stories.length > 0 && (
        <section aria-labelledby="news-title">
          <h2 id="news-title" className={H2}>In the news</h2>
          <StoryFeed feed={{ ...latest, stories }} emptyMessage="" headingLevel="h3" />
        </section>
      )}

      <ModelCredits ratedOn={model.ratedOn} />
      <NewsletterCTA variant="compact" />
    </article>
  );
}
