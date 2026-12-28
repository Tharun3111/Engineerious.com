import type { Metadata } from "next";
import Link from "next/link";

import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PageHead } from "@/components/PageHead";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Subscribe",
  description:
    "AI engineering guides, model comparisons and practical analysis by email, when a new piece is ready.",
  alternates: { canonical: "/subscribe" },
};

export default function SubscribePage() {
  return (
    <div>
      <PageHead>
        <h1 className="font-display">Get new writing by email</h1>
        <p className="mb-6 mt-4 max-w-[58ch] text-[18px] leading-7 text-muted">
          AI engineering guides, model comparisons and practical analysis, sent when a new piece is ready. A person reviews each one.
        </p>
        <NewsletterCTA hideHeading blurb="Sent only when there is something worth reading. Unsubscribe in one click." />
      </PageHead>

      <section className="mt-8 max-w-4xl divide-y divide-rule-strong text-[16px] text-muted sm:mt-12">
        <div className="grid gap-2 py-6 sm:grid-cols-[10rem_1fr]">
          <h2 className="font-semibold text-fg">What you get</h2>
          <p className="max-w-[58ch]">Practical guides and analysis, with the evidence and the limits behind every conclusion. A person reviews each email.</p>
        </div>
        <div className="grid gap-2 py-6 sm:grid-cols-[10rem_1fr]">
          <h2 className="font-semibold text-fg">What you don’t get</h2>
          <p className="max-w-[58ch]">Daily sends, engagement bait, automated link dumps, or your email address in anyone else&rsquo;s list.</p>
        </div>
        <div className="grid gap-2 py-6 sm:grid-cols-[10rem_1fr]">
          <h2 className="font-semibold text-fg">Want news every day?</h2>
          <p className="max-w-[58ch]">
            Read the <Link href="/daily" className="text-accent underline underline-offset-2">Daily brief</Link>, or put it{" "}
            <Link href="/calendar#subscribe" className="text-accent underline underline-offset-2">in your own calendar</Link>. Neither needs your email address.
          </p>
        </div>
      </section>

      {/*
        Optional secondary embed. The form above is the real signup path (Resend);
        this only renders if NEXT_PUBLIC_BEEHIIV_EMBED_URL is set.
      */}
      {env.beehiivEmbedUrl && (
        <section className="mt-10 border-t border-rule pt-6">
          <h2 className="section-label mb-2">Or use the beehiiv form</h2>
          <iframe
            src={env.beehiivEmbedUrl}
            title="beehiiv subscribe form"
            className="h-[86px] w-full border-0"
            loading="lazy"
          />
        </section>
      )}
    </div>
  );
}
