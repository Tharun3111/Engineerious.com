import Link from "next/link";

import { authorLine, type PaperView } from "@/lib/papers";
import { longDate } from "@/lib/time";

/** Papers in the order given. The vote count leads each row because it decides the order. */
export function PaperList({ papers, headingLevel: Heading = "h3" }: { papers: PaperView[]; headingLevel?: "h2" | "h3" }) {
  return (
    <ol className="divide-y divide-rule border-y border-rule">
      {papers.map((paper) => (
        <li key={paper.id} className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-4 py-6 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-6">
          <p className="pt-0.5 text-center">
            <span className="block font-mono text-[18px] font-semibold leading-7">{paper.votes}</span>
            <span className="block text-[13px] text-muted">{paper.votes === 1 ? "vote" : "votes"}</span>
          </p>
          <div>
            <Heading className="text-[18px] font-semibold leading-snug">
              <Link href={`/papers/${paper.id}`} className="hover:text-accent">{paper.title}</Link>
            </Heading>
            {paper.summary && <p className="mt-2 max-w-[62ch] text-[16px] leading-7">{paper.summary.inShort}</p>}
            <p className="mt-2 text-[14px] leading-6 text-muted">
              {[authorLine(paper.authors), longDate(paper.publishedAt.slice(0, 10))].filter(Boolean).join(" · ")}
            </p>
            {paper.repoUrl && (
              <a href={paper.repoUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Code for ${paper.title}`} className="inline-flex min-h-11 items-center text-[14.5px] text-accent hover:underline">
                Code&nbsp;<span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
