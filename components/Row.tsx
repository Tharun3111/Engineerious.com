import Link from "next/link";

import type { Item } from "@/db/schema";
import { hostname } from "@/lib/dedupe";
import { isHttpUrl } from "@/lib/editorial-safety";
import { sectionFor } from "@/lib/sections";
import { timeAgo } from "@/lib/time";

/** Matches lib/sources.ts's "4-5 = primary lab / first-party release" band. */
const PRIMARY_SOURCE_THRESHOLD = 4;

/**
 * The card for reviewed items on /archive/[date], where a heading already names the
 * type. Stories, models, papers and projects have their own lists.
 */
export function Row({ item, rank }: { item: Item; rank: number }) {
  const section = sectionFor(item.type);
  const safeItemUrl = isHttpUrl(item.url);
  const host = safeItemUrl ? hostname(item.url) : "";
  const rawDiscussion = (item.rawJson as { discussion?: unknown } | null)?.discussion;
  const discussion =
    typeof rawDiscussion === "string" && isHttpUrl(rawDiscussion) ? rawDiscussion : null;
  const isPrimarySource = item.sourceWeight >= PRIMARY_SOURCE_THRESHOLD;

  return (
    <li className="card card-hover flex gap-3 p-4">
      <span aria-hidden className="w-6 shrink-0 pt-0.5 text-right font-mono text-[13px] tabular-nums text-muted">
        {rank}
      </span>

      <div className="min-w-0 flex-1">
        {isPrimarySource && (
          <p className="mb-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-wide text-positive">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-positive" />
            Primary source
          </p>
        )}

        <p className="text-[17px] font-semibold leading-snug tracking-[-0.01em]">
          {safeItemUrl ? (
            <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-accent-strong hover:underline hover:decoration-1 hover:underline-offset-2">
              {item.title}
            </a>
          ) : (
            <span>{item.title}</span>
          )}
        </p>

        {item.aiNote && (
          <p className="mt-1 text-[13.5px] text-muted">
            <span className="mr-1 font-mono text-[11px] uppercase tracking-wide text-accent-strong">
              AI-generated context
            </span>
            {item.aiNote}
          </p>
        )}

        {!item.aiNote && item.summary && (
          <p className="mt-1 line-clamp-2 text-[13.5px] text-muted">{item.summary}</p>
        )}

        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[12px] text-muted">
          {host && (
            <>
              <span className="text-fg/70">{host}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <span>{timeAgo(item.publishedAt ?? item.firstSeen)}</span>
          {item.points > 0 && (
            <>
              <span aria-hidden>·</span>
              <span>{item.points} pts</span>
            </>
          )}
          <span aria-hidden>·</span>
          <Link href={`${section.path}/${item.id}`} className="hover:text-fg">
            View details
          </Link>
          {discussion && (
            <>
              <span aria-hidden>·</span>
              <a href={discussion} target="_blank" rel="noopener noreferrer" className="hover:text-fg">
                Join discussion
              </a>
            </>
          )}
        </p>
      </div>
    </li>
  );
}
