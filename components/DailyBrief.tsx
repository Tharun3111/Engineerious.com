import Link from "next/link";

import { DateLeaf } from "@/components/DateLeaf";
import { DailyBack } from "@/components/DailyEdition";
import { AiLabel } from "@/components/Explanation";
import { DailyQuickSheet } from "@/components/DailyQuickSheet";
import { PageHead } from "@/components/PageHead";
import { ShareActions } from "@/components/ShareActions";
import type { PublicDailyBrief } from "@/lib/daily-queries";

const categoryLabels = {
  models: "Models",
  agents: "Agents",
  research: "Research",
  open_source: "Open source",
  frameworks: "Frameworks",
  infrastructure: "Infrastructure",
  business: "Business",
  developer_tools: "Developer tools",
} as const;

function formatEditorialDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00.000Z`));
}

function sourceName(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

function SourceLinks({ urls }: { urls: string[] }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1" aria-label="Sources">
      {urls.map((url) => (
        <li key={url}>
          <Link
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-[14px] font-medium text-accent hover:underline"
          >
            {sourceName(url)}
            <span className="sr-only"> (opens in a new tab)</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

type BriefModule = {
  label: string;
  title: string;
  body: string;
  meta?: string[];
  sourceUrls: string[];
};

function DailyModule({ module }: { module: BriefModule }) {
  return (
    <section className="border-t border-rule py-6">
      <p className="section-label">{module.label}</p>
      <h3 className="font-display mt-1 text-[18px] leading-snug">{module.title}</h3>
      {module.meta?.length ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={`${module.label} details`}>
          {module.meta.map((entry) => (
            <li key={entry} className="pill">
              {entry}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 max-w-[58ch] text-[14px] leading-7 text-muted">{module.body}</p>
      <SourceLinks urls={module.sourceUrls} />
    </section>
  );
}

export function DailyBrief({ entry: { brief, reviewed }, shareUrl, back = false }: { entry: PublicDailyBrief; shareUrl: string; back?: boolean }) {
  const modules: BriefModule[] = [];
  if (brief.oneThingToLearn) {
    modules.push({
      label: "One thing to learn",
      title: brief.oneThingToLearn.title,
      body: brief.oneThingToLearn.explanation,
      sourceUrls: brief.oneThingToLearn.sourceUrls,
    });
  }
  if (brief.modelToKnow) {
    const meta = [
      brief.modelToKnow.modelSize,
      brief.modelToKnow.contextWindow,
      brief.modelToKnow.license,
    ].filter((entry): entry is string => entry !== null);
    modules.push({
      label: "Model to know",
      title: brief.modelToKnow.name,
      body: `${brief.modelToKnow.whatItDoes} ${brief.modelToKnow.whyInteresting}`,
      meta,
      sourceUrls: brief.modelToKnow.sourceUrls,
    });
  }
  if (brief.toolOfTheDay) {
    modules.push({
      label: "Tool of the day",
      title: brief.toolOfTheDay.name,
      body: `${brief.toolOfTheDay.whatItIs} ${brief.toolOfTheDay.whenToUse}`,
      sourceUrls: brief.toolOfTheDay.sourceUrls,
    });
  }
  if (brief.paperWorthKnowing) {
    modules.push({
      label: "Paper worth knowing",
      title: brief.paperWorthKnowing.title,
      body: brief.paperWorthKnowing.takeaway,
      sourceUrls: brief.paperWorthKnowing.sourceUrls,
    });
  }

  return (
    <article className="lg:col-span-2">
      <PageHead aside={<DateLeaf date={brief.date} topics={[]} />}>
        {back && <DailyBack />}
        {reviewed && (
          <p className="flex flex-wrap items-center gap-3 text-[16px] font-medium">
            Reviewed Daily Brief <span className="pill pill-accent">Human approved</span>
          </p>
        )}
        <h1 className="long font-display mt-3">{brief.title}</h1>
        <p className="mt-4 max-w-[58ch] text-[18px] leading-7 text-muted">{brief.summary}</p>
        {!reviewed && (
          <div className="mt-4 flex flex-wrap items-center gap-3 text-[16px] leading-6">
            <AiLabel />
            <p className="max-w-[58ch]">
              AI chose and wrote this brief from the sources linked below. No person checked it first.{" "}
              <Link href="/editorial-standards#daily-brief" className="text-accent">How this works</Link>
            </p>
          </div>
        )}
        <p className="mt-4 flex flex-wrap items-center gap-x-5 text-[16px] text-muted">
          <time dateTime={brief.date}>{formatEditorialDate(brief.date)}</time>
          {!back && <Link href={`/daily/${brief.date}`} className="inline-flex min-h-11 items-center text-accent">Permanent issue</Link>}
        </p>
      </PageHead>

      <div className="my-8">
        <DailyQuickSheet brief={brief} />
      </div>

      <section aria-labelledby="daily-stories-title">
        <div className="pb-1">
          <h2 id="daily-stories-title" className="font-display text-[24px]">
            {reviewed ? "Today’s reviewed stories" : "Today’s stories"}
          </h2>
        </div>
        <ol className="divide-y divide-rule">
          {brief.stories.map((story) => (
            <li key={story.id} id={story.id} className="scroll-mt-24 py-7 sm:py-8">
              <article className="grid gap-5 lg:grid-cols-[7rem_minmax(0,1fr)] lg:gap-8">
                <div>
                  <p className="text-[14px] font-medium text-accent-strong">
                    {categoryLabels[story.category]}
                  </p>
                  <p className="mt-2 text-[14px] leading-5 text-muted">{story.sourceLabel}</p>
                </div>
                <div>
                  <h3 className="font-display max-w-[34ch] text-[21px] leading-[1.35]">
                    {story.headline}
                  </h3>
                  <dl className="mt-5 grid gap-5 sm:grid-cols-3 sm:gap-6">
                    <div>
                      <dt className="section-label">What happened</dt>
                      <dd className="mt-2 text-[14px] leading-6 text-muted">{story.whatHappened}</dd>
                    </div>
                    <div>
                      <dt className="section-label">Why it matters</dt>
                      <dd className="mt-2 text-[14px] leading-6 text-muted">{story.whyItMatters}</dd>
                    </div>
                    <div>
                      <dt className="section-label">For engineers</dt>
                      <dd className="mt-2 text-[14px] leading-6 text-fg">{story.forEngineers}</dd>
                    </div>
                  </dl>
                  <SourceLinks urls={story.sourceUrls} />
                </div>
              </article>
            </li>
          ))}
        </ol>
        {!reviewed && (
          <p className="max-w-[58ch] border-t border-rule py-4 text-[16px] leading-7 text-muted">
            These notes are for engineers.{" "}
            <Link href="/calendar" className="text-accent">See the day&rsquo;s stories for your role</Link>
          </p>
        )}
      </section>

      {modules.length ? (
        <section aria-labelledby="daily-learning-title" className="mt-4 border-b border-rule">
          <h2 id="daily-learning-title" className="sr-only">
            Learning notes and spotlights
          </h2>
          {modules.map((module) => (
            <DailyModule key={module.label} module={module} />
          ))}
        </section>
      ) : null}

      {reviewed && (
        <section aria-labelledby="my-take-title" className="my-10 border-l-2 border-accent pl-5 sm:pl-7">
          <h2 id="my-take-title" className="font-display mt-2 text-[21px]">
            Editor&rsquo;s take
          </h2>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-8 text-fg">{brief.myTake}</p>
        </section>
      )}

      <section aria-labelledby="share-daily-title" className="border-y border-rule py-6">
        <h2 id="share-daily-title" className="section-label">Share this issue</h2>
        <p className="mt-2 max-w-[58ch] text-[14px] leading-6 text-muted">
          The link always opens this day&rsquo;s issue.
        </p>
        <ShareActions title={brief.title} text={brief.summary} url={shareUrl} />
      </section>
    </article>
  );
}
