"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { errorMessage } from "@/lib/error-message";
import type { OpenReport } from "@/lib/explanation-queries";
import { REPORT_REASONS } from "@/lib/explanations";

/** The site-wide off switch for AI text, and what readers have reported. */
export function ExplanationControls({ enabled, reports }: { enabled: boolean; reports: OpenReport[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/explanations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(result.error ?? `${response.status} ${response.statusText}`);
      }
      router.refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {error && <p role="alert" className="mb-2 text-[13px] text-alarm">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[14.5px]">
          AI text is <strong>{enabled ? "on" : "off"}</strong>.
        </p>
        <button type="button" disabled={busy} onClick={() => send({ action: "switch", enabled: !enabled })} className="btn btn-secondary btn-sm disabled:opacity-60">
          {enabled ? "Turn off everywhere" : "Turn on"}
        </button>
      </div>
      <h3 className="mt-5 text-[14.5px] font-semibold">Reports from readers ({reports.length})</h3>
      {reports.length === 0 ? (
        <p className="mt-1 text-[13.5px] text-muted">No open reports.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {reports.map((report) => (
            <li key={report.id} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-[12rem] flex-1 text-[14.5px]">
                <a href={report.href} className="text-accent underline underline-offset-2">{report.title}</a>
                <p className="mt-1">{REPORT_REASONS[report.reason as keyof typeof REPORT_REASONS] ?? report.reason}</p>
                {report.note && <p className="mt-1 whitespace-pre-line break-words text-muted">{report.note}</p>}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => send({ action: "resolve", reportId: report.id })}
                aria-label={`Close the report on ${report.title}`}
                className="btn btn-secondary btn-sm disabled:opacity-60"
              >
                Close report
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
