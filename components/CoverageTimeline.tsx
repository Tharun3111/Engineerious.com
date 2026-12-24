import type { StoryView, TimeBasis } from "@/lib/stories";
import { timeGap } from "@/lib/time-gap";

const CLOCK = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

const BASIS_LABEL: Record<TimeBasis, string> = { published: "", shared: "Shared on Hacker News ", found: "Found " };

/** Who published first, who followed, and how long after. Order is the information. */
export function CoverageTimeline({ story }: { story: StoryView }) {
  return (
    <ol className="border-l-2 border-rule-strong">
      {story.coverage.map((report, index) => {
        // A gap is only true between two publish times.
        const comparable = story.coverage[0].timeBasis === "published" && report.timeBasis === "published";
        const gap = comparable ? timeGap(story.firstPublishedAt, report.publishedAt) : null;
        return (
          <li key={report.id} className="relative pb-8 pl-6 last:pb-0">
            <span
              aria-hidden="true"
              className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-accent ${index === 0 ? "bg-accent" : "bg-bg"}`}
            />
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-semibold">{report.publisher}</span>
              {report.isPrimary && <span className="text-[13px] font-medium text-positive">Original source</span>}
              <span className="font-mono text-[11.5px] text-muted">
                {BASIS_LABEL[report.timeBasis]}
                <time dateTime={report.publishedAt}>{CLOCK.format(new Date(report.publishedAt))} UTC</time>
                {gap && <span className="ml-2 text-fg">{gap}</span>}
              </span>
            </p>
            <a
              href={report.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="mt-1 inline-block py-1 text-[16px] leading-6 text-accent underline-offset-2 hover:underline"
            >
              {report.title} <span aria-hidden="true">↗</span>
            </a>
            {report.discussion && (
              <p>
                <a
                  href={report.discussion}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-block py-1 text-[13.5px] text-muted underline underline-offset-2 hover:text-fg"
                >
                  Discussion on Hacker News
                </a>
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
