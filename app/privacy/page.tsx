import type { Metadata } from "next";
import Link from "next/link";

import { env } from "@/lib/env";
import { contactHref, publicContactEmail } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How Engineerious handles page analytics, newsletter addresses, problem reports, and sharing controls.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  const contactEmail = publicContactEmail(env.contactEmail);

  return (
    <article className="mx-auto max-w-[860px] py-10 sm:py-14">
      <header className="measure border-b border-fg pb-8">
        <h1 className="font-display mt-3 text-balance text-[30px] font-semibold leading-[1.2] tracking-[-0.035em] sm:text-[36px]">
          Privacy, in plain language.
        </h1>
        <p className="mt-4 max-w-[58ch] text-[16px] leading-7 text-muted">
          Engineerious measures which public pages are useful and keeps the private editorial desk out of analytics. It does not run advertising or behavior-tracking profiles.
        </p>
        <p className="mt-5 text-[14px] text-muted">
          Effective <time dateTime="2026-12-25">December 25, 2026</time>
        </p>
      </header>

      <div className="measure divide-y divide-rule">
        <section aria-labelledby="privacy-analytics" className="py-7">
          <h2 id="privacy-analytics" className="font-display text-[21px] font-semibold">Page analytics</h2>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            The site uses the base Vercel Web Analytics integration for aggregate pageview counts. Before a pageview leaves the browser, Engineerious removes the query string and URL fragment and drops every <code className="font-mono text-[14px] text-fg">/admin</code> visit.
          </p>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            The integration accepts pageviews only. Engineerious sends no custom analytics events, search text, newsletter addresses, or account identifiers to analytics.
          </p>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            To learn whether people come back, your browser stores the dates of your last two visits. On a later day it sends one extra pageview, <code className="font-mono text-[14px] text-fg">/-/returning</code>, at most once a day. The dates stay in your browser, where the <Link className="text-accent underline underline-offset-2" href="/calendar">calendar</Link> also uses them to show what you missed. The count does not say who you are or what you read. It is not sent if your browser asks sites not to track you.
          </p>
        </section>

        <section aria-labelledby="privacy-consent" className="py-7">
          <h2 id="privacy-consent" className="font-display text-[21px] font-semibold">Consent and cookies</h2>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            The current analytics setup is cookie-free, so there is no analytics consent banner. If Engineerious later adds advertising, session replay, nonessential cookies, or behavior-level tracking, this policy and the consent flow must change before those tools go live.
          </p>
        </section>

        <section aria-labelledby="privacy-for-you" className="py-7">
          <h2 id="privacy-for-you" className="font-display text-[21px] font-semibold">Your role, topics, and saved stories</h2>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            These choices, and your light or dark appearance, are kept in your browser and never sent to Engineerious. Every reader downloads the same stories, and your own browser puts them in order. Clear them at any time on <Link className="text-accent underline underline-offset-2" href="/you">For you</Link>; clearing your browser data removes them too.
          </p>
        </section>

        <section aria-labelledby="privacy-newsletter" className="py-7">
          <h2 id="privacy-newsletter" className="font-display text-[21px] font-semibold">Newsletter</h2>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            If you subscribe, Engineerious uses the email address you submit to manage and deliver the newsletter through its email service provider. It is not added to page analytics. Every delivered issue includes an unsubscribe route; unsubscribing stops future sends.
          </p>
        </section>

        <section aria-labelledby="privacy-reports" className="py-7">
          <h2 id="privacy-reports" className="font-display text-[21px] font-semibold">Problem reports</h2>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            &ldquo;Report a problem&rdquo; saves the story, the reason you chose, and any note you write. It does not ask who you are. To limit abuse, a scrambled form of your network address that cannot be read back is counted for a short time and is not linked to the report.
          </p>
        </section>

        <section aria-labelledby="privacy-sharing" className="py-7">
          <h2 id="privacy-sharing" className="font-display text-[21px] font-semibold">Sharing and outbound links</h2>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            Share controls use your browser&rsquo;s native share sheet or copy a public permalink. Email, LinkedIn, and X receive the public title and URL only after you choose their link. Source links and other external sites apply their own privacy terms after you leave Engineerious.
          </p>
        </section>

        <section aria-labelledby="privacy-choices" className="py-7">
          <h2 id="privacy-choices" className="font-display text-[21px] font-semibold">Your choices</h2>
          <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            You can use the public site without an account, decline the newsletter, unsubscribe from an issue, or block analytics with your browser or content blocker.
            {contactEmail ? (
              <> For a privacy question, email <a className="text-accent underline underline-offset-2" href={`mailto:${contactEmail}`}>{contactEmail}</a>.</>
            ) : contactHref(env) ? (
              <> For a privacy question, use the <Link className="text-accent underline underline-offset-2" href="/about#connect">contact details on the About page</Link>.</>
            ) : null}
          </p>
        </section>
      </div>
    </article>
  );
}
