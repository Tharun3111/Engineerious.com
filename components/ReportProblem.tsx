"use client";

import Link from "next/link";
import { useState } from "react";

import { REPORT_REASONS } from "@/lib/explanations";

type Status = "idle" | "sending" | "sent" | "failed";

const FAILED = "Your report could not be sent.";

/** Lets a reader flag a story or a paper without an account or an email address. */
export function ReportProblem({ about }: { about: { storyId: number } | { paperId: string } }) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState(FAILED);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setStatus("sending");
    try {
      const response = await fetch("/api/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...fields, ...about }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) setError(body.error ?? FAILED);
      setStatus(response.ok ? "sent" : "failed");
    } catch {
      setError(FAILED);
      setStatus("failed");
    }
  }

  return (
    <details className="group border-y border-rule">
      <summary className="flex min-h-11 cursor-pointer items-center py-2 text-[14.5px] font-medium">
        <span aria-hidden="true" className="mr-2 inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none">›</span>
        Report a problem
      </summary>
      {status === "sent" ? (
        <p role="status" className="pb-5 text-[15px] leading-7">
          Report sent. Thank you. If something is wrong, it will be corrected or taken down.
        </p>
      ) : (
        <form onSubmit={send} className="space-y-4 pb-5">
          <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
            <label htmlFor="report-company">Company</label>
            <input id="report-company" name="company" type="text" tabIndex={-1} autoComplete="off" />
          </div>
          <fieldset>
            <legend className="text-[14px] font-semibold">What is the problem?</legend>
            {Object.entries(REPORT_REASONS).map(([value, label]) => (
              <label key={value} className="flex min-h-11 items-center gap-3 text-[15px]">
                <input type="radio" name="reason" value={value} required className="h-4 w-4 accent-[var(--accent)]" />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="block text-[14px] font-semibold">
            Details <span className="font-normal text-muted">(optional; please leave out personal information)</span>
            <textarea name="note" maxLength={500} rows={3} className="field mt-1.5 font-normal" />
          </label>
          <button type="submit" disabled={status === "sending"} className="btn btn-secondary disabled:opacity-60">
            {status === "sending" ? "Sending…" : "Send report"}
          </button>
          {status === "failed" && (
            <p role="alert" className="text-[14px] text-alarm">
              {error} You can also use the <Link href="/corrections" className="underline">corrections page</Link>.
            </p>
          )}
        </form>
      )}
    </details>
  );
}
