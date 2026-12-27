import type { Metadata } from "next";
import Link from "next/link";

import { PageHead } from "@/components/PageHead";
import { ReaderDesk } from "@/components/ReaderDesk";

export const metadata: Metadata = {
  title: "For you",
  description: "Choose your role and topics, and find the stories you saved.",
  alternates: { canonical: "/you" },
  // The same empty page for every visitor but its owner.
  robots: { index: false, follow: true },
};

export default function YouPage() {
  return (
    <div className="space-y-10">
      <PageHead>
        <h1 className="font-display">For you</h1>
        <p className="mt-4 max-w-[58ch] text-[18px] leading-7 text-muted">
          No account needed. Your choices are kept only in this browser and are never sent to us.{" "}
          <Link href="/privacy#privacy-for-you" className="text-accent underline underline-offset-2">Privacy</Link>
        </p>
      </PageHead>
      <ReaderDesk />
    </div>
  );
}
