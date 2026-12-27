import type { Metadata } from "next";
import Link from "next/link";

import { PageHead } from "@/components/PageHead";
import { env } from "@/lib/env";
import { publicContactEmail } from "@/lib/site";

export const metadata: Metadata = {
  title: "Corrections Policy",
  description: "How Engineerious handles factual errors, updates, and corrections after publication.",
  alternates: { canonical: "/corrections" },
};

export default function CorrectionsPage() {
  const contactEmail = publicContactEmail(env.contactEmail);

  return (
    <div>
      <PageHead>
        <h1 className="font-display">
          Errors get fixed and marked, not quietly edited away.
        </h1>
      </PageHead>

      <section className="prose py-10 sm:py-14">
        <h2>Reporting an error in a news story</h2>
        <p>
          Open the story and use &ldquo;Report a problem&rdquo;. No account or email is needed, so
          we cannot reply. The editor reads each report. AI explanations are not edited by hand:
          a wrong one is taken down, and a story grouped wrongly is hidden or regrouped.
        </p>

        <h2>Reporting an error in an article</h2>
        <p>
          If a post states something factually wrong (a misquoted number, a
          misattributed source, a claim that doesn&rsquo;t hold up), email{" "}
          {contactEmail ? (
            <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
          ) : (
            <Link href="/about#connect">the address on the About page</Link>
          )}{" "}
          with the post URL and what&rsquo;s wrong. Every report gets a reply.
        </p>

        <h2>What happens after a report</h2>
        <ul>
          <li>
            <strong>Factual error in a claim, number, or attribution:</strong> the
            post is corrected, and the post&rsquo;s last-modified date updates to
            reflect it. Corrections that change the meaning of a
            claim are noted inline in the piece.
          </li>
          <li>
            <strong>Outdated but not wrong when written</strong> (a tool changed
            pricing, a model was deprecated): treated as an update, not a correction,
            and handled the same way: noted and dated.
          </li>
          <li>
            <strong>Typo or formatting issue:</strong> fixed silently. These don&rsquo;t
            change what the post claims.
          </li>
        </ul>

        <h2>What doesn&rsquo;t happen</h2>
        <p>
          A published post is not unpublished to make an error disappear, and a
          correction is not backdated. If something was wrong, the record shows that
          it was wrong and when it was fixed. See{" "}
          <Link href="/editorial-standards">editorial standards</Link> for how articles
          are reviewed before publication, and how AI explanations are checked.
        </p>
      </section>
    </div>
  );
}
