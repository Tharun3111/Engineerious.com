import Link from "next/link";

import { AUDIENCES, type ExplanationView } from "@/lib/explanations";

/** Shown wherever explanations appear: nobody reviews them before they publish. */
export function AiLabel() {
  return <span className="pill pill-accent">AI-generated</span>;
}

/** The same news for each kind of reader. */
export function AudienceNotes({ explanation }: { explanation: ExplanationView }) {
  return (
    <dl className="divide-y divide-rule border-y border-rule">
      {AUDIENCES.map(({ key, label }) => (
        <div key={key} className="grid gap-1 py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6">
          <dt className="text-[14.5px] font-semibold leading-7">{label}</dt>
          <dd className="text-[16px] leading-7">{explanation[key]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What a story means, written by AI from the reports it cites. */
export function Explanation({ explanation }: { explanation: ExplanationView }) {
  const count = explanation.sources.length;
  return (
    <section aria-labelledby="explained-title" className="mt-10 max-w-[46rem]">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="explained-title" className="font-display text-[20px] font-semibold">
          What it means
        </h2>
        <AiLabel />
      </div>
      <p className="mt-2 text-[14.5px] leading-6 text-muted">
        Written by AI from {count === 1 ? "the report" : `the ${count} reports`} named at the end. No person checked it first, so open a
        source before you rely on it.{" "}
        <Link href="/editorial-standards#ai-explanations" className="text-accent underline underline-offset-2">
          How this works
        </Link>
      </p>

      <h3 className="mt-6 text-[16px] font-semibold">What happened</h3>
      <p className="mt-1 text-[17px] leading-8">{explanation.whatHappened}</p>
      <h3 className="mt-5 text-[16px] font-semibold">Why it matters</h3>
      <p className="mt-1 text-[17px] leading-8">{explanation.whyItMatters}</p>

      <div className="mt-6">
        <AudienceNotes explanation={explanation} />
      </div>
      {explanation.tryThis && (
        <p className="mt-6 rounded-[8px] bg-accent-tint p-4 text-[16px] leading-7">
          <strong className="font-semibold">Try this: </strong>
          {explanation.tryThis}
        </p>
      )}

      <p id="based-on" className="mt-6 text-[14px] font-semibold">Based on</p>
      <ul aria-labelledby="based-on" className="flex flex-wrap gap-x-5">
        {explanation.sources.map((source) => (
          <li key={source.id}>
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex min-h-11 items-center text-[14.5px] text-accent underline-offset-2 hover:underline"
            >
              {source.publisher}&nbsp;<span aria-hidden="true">↗</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
