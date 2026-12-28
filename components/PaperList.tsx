import Link from "next/link";

import { barShare, PodiumCard } from "@/components/Podium";
import { authorLine, type PaperView } from "@/lib/papers";
import { longDate } from "@/lib/time";

const PLACES = ["Most votes", "Second", "Third"];
const day = (paper: PaperView) => longDate(paper.publishedAt.slice(0, 10));

function CodeLink({ paper }: { paper: PaperView }) {
  if (!paper.repoUrl) return null;
  return (
    <a href={paper.repoUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Code for ${paper.title}`} className="btn btn-secondary btn-sm relative z-[1]">
      Code
    </a>
  );
}

/** The papers with the most votes, with the count cut out of each. */
export function PaperPodium({ papers }: { papers: PaperView[] }) {
  return (
    <ol className="podium">
      {papers.map((paper, index) => (
        <PodiumCard key={paper.id} topic="research" first={index === 0} label={PLACES[index]} note={day(paper)} number={paper.votes} unit={paper.votes === 1 ? "vote" : "votes"}>
          <h3 className="font-display text-pretty text-[21px] leading-[1.2] [overflow-wrap:anywhere] sm:text-[24px]">
            <Link href={`/papers/${paper.id}`} className="after:absolute after:inset-0 after:content-[''] hover:text-accent">{paper.title}</Link>
          </h3>
          {paper.summary && <p className="mt-3 text-[16px] leading-6">{paper.summary.inShort}</p>}
          <div className="mt-auto flex items-end justify-between gap-4 pt-5">
            <p className="text-[14px] leading-5 text-muted">{authorLine(paper.authors)}</p>
            <CodeLink paper={paper} />
          </div>
        </PodiumCard>
      ))}
    </ol>
  );
}

/**
 * Papers in the order given, as an index. The bar over each row is its share of `most`
 * votes, so a page can measure every row against the paper at the top.
 */
export function PaperList({ papers, start = 1, most = Math.max(...papers.map(({ votes }) => votes)), headingLevel: Heading = "h3" }: {
  papers: PaperView[];
  start?: number;
  most?: number;
  headingLevel?: "h2" | "h3";
}) {
  return (
    <ol start={start} data-topic="research" className="index">
      {papers.map((paper) => (
        <li key={paper.id} style={barShare(paper.votes, most)} className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-4 gap-y-3 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-x-6 lg:grid-cols-[4rem_minmax(0,1fr)_16rem_5rem] lg:gap-x-10">
          <p>
            <span className="font-display block text-[24px] leading-7 tabular-nums">{paper.votes}</span>
            <span className="block text-[14px] text-muted">{paper.votes === 1 ? "vote" : "votes"}</span>
          </p>
          <div className="min-w-0">
            <Heading className="text-pretty text-[18px] font-semibold leading-snug [overflow-wrap:anywhere]">
              <Link href={`/papers/${paper.id}`} className="-my-2.5 inline-block py-2.5 hover:text-accent">{paper.title}</Link>
            </Heading>
            {paper.summary && <p className="mt-1.5 max-w-[58ch] text-[16px] leading-6">{paper.summary.inShort}</p>}
          </div>
          <p className="col-start-2 text-[14px] leading-6 text-muted lg:col-start-3">
            {[authorLine(paper.authors), day(paper)].filter(Boolean).join(", ")}
          </p>
          <div className="col-start-2 empty:hidden lg:col-start-4 lg:text-right"><CodeLink paper={paper} /></div>
        </li>
      ))}
    </ol>
  );
}
