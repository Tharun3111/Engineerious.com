"use client";

import { useId, useState } from "react";

type Status = "idle" | "submitting" | "ok" | "error";

const FAILED = "We couldn't add this email. Try again in a few minutes.";

/**
 * Posts to our own /api/subscribe rather than embedding beehiiv's script, so the
 * form works with third-party scripts blocked and /qa can assert on the response.
 */
export function NewsletterCTA({
  variant = "inline",
  heading = "Get new writing by email",
  blurb = "AI engineering guides, model comparisons and practical analysis, sent when a new piece is ready. A person reviews every email, and there is no automatic daily send.",
  hideHeading = false,
}: {
  variant?: "inline" | "compact";
  heading?: string;
  blurb?: string;
  /** Skip the eyebrow+heading pair — for pages that already have an equivalent
   *  H1 immediately above this component, so the two don't repeat each other. */
  hideHeading?: boolean;
}) {
  const fieldId = useId();
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("submitting");
    setMessage("");

    let error: string | undefined;
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, company }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok || !body.ok) error = body.error || FAILED;
    } catch {
      // The browser's own wording ("Failed to fetch") helps nobody.
      error = FAILED;
    }

    setStatus(error ? "error" : "ok");
    setMessage(error ?? "Thanks. Your signup request has been received.");
    if (error) return;
    setEmail("");
    setCompany("");
  }

  const compact = variant === "compact";

  return (
    <section
      data-testid="newsletter-cta"
      className={hideHeading ? "" : "card p-6 sm:p-9"}
    >
      <div className={hideHeading ? "" : "grid gap-x-14 gap-y-1 lg:grid-cols-2 lg:items-end"}>
        <div>
        {!hideHeading && (
          <>
            <h2 className={`font-display leading-[1.08] ${compact ? "text-[21px] sm:text-[24px]" : "text-[24px] sm:text-[30px]"}`}>
              {heading}
            </h2>
          </>
        )}
        <p
          className={
            hideHeading
              ? "max-w-[58ch] text-[16px] leading-7 text-muted"
              : "mt-3 max-w-[58ch] text-[16px] leading-7 text-muted"
          }
        >
          {blurb}
        </p>
        </div>

        <div>
        <form
          onSubmit={onSubmit}
          className="relative mt-4 max-w-2xl"
          aria-busy={status === "submitting"}
        >
          <label htmlFor={`${fieldId}-email`} className="block text-[14px] font-semibold text-fg">
            Email address
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              id={`${fieldId}-email`}
              name="email"
              type="email"
              required
              maxLength={320}
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              className="field min-w-0 flex-1"
            />
            <button type="submit" disabled={status === "submitting"} className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-60">
              {status === "submitting" ? "Subscribing…" : "Subscribe for updates"}
            </button>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-[10000px] top-auto h-px w-px overflow-hidden opacity-0"
          >
            <label htmlFor={`${fieldId}-company`}>Company</label>
            <input
              id={`${fieldId}-company`}
              name="company"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={company}
              onChange={(event) => setCompany(event.target.value)}
            />
          </div>
        </form>

        {message && (
          <p
            role="status"
            data-subscribe-status={status}
            aria-live="polite"
            className={`mt-3 text-[14px] ${status === "error" ? "font-medium text-alarm" : "text-muted"}`}
          >
            {message}
          </p>
        )}
        </div>
      </div>
    </section>
  );
}
