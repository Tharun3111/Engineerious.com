import Link from "next/link";

import type { PaperSummary as Summary } from "@/db/schema";
import { AiLabel } from "@/components/Explanation";

const PARTS = [
  { key: "problem", label: "The problem" },
  { key: "approach", label: "What they did" },
  { key: "found", label: "What they report" },
  { key: "meaning", label: "What it could mean" },
  { key: "caution", label: "Keep in mind" },
] as const satisfies readonly { key: keyof Summary; label: string }[];

/** A paper for people who do not read papers. Written by AI from the abstract. */
export function PaperSummary({ summary }: { summary: Summary }) {
  return (
    <section aria-labelledby="summary-title" className="mt-10 max-w-[46rem]">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="summary-title" className="font-display text-[20px] font-semibold">In plain words</h2>
        <AiLabel />
      </div>
      <p className="mt-2 text-[14.5px] leading-6 text-muted">
        Written by AI from the abstract only, not the full paper. No person checked it first, so open the paper before you rely on it.{" "}
        <Link href="/editorial-standards#ai-explanations" className="text-accent underline underline-offset-2">How this works</Link>
      </p>
      <p className="mt-6 text-[19px] font-medium leading-8">{summary.inShort}</p>
      <dl className="mt-6 divide-y divide-rule border-y border-rule">
        {PARTS.map(({ key, label }) =>
          summary[key] ? (
            <div key={key} className="grid gap-1 py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6">
              <dt className="text-[14.5px] font-semibold leading-7">{label}</dt>
              <dd className="text-[16px] leading-7">{summary[key]}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {summary.terms.length > 0 && (
        <div className="mt-8 rounded-[8px] bg-accent-tint p-5">
          <h3 className="text-[16px] font-semibold">Words to know</h3>
          <dl className="mt-3 space-y-3">
            {summary.terms.map(({ term, meaning }) => (
              <div key={term} className="text-[15.5px] leading-7">
                <dt className="font-semibold">{term}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
