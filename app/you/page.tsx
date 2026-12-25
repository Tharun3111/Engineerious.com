import type { Metadata } from "next";
import Link from "next/link";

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
    <div className="space-y-10 py-10 sm:py-14">
      <header>
        <h1 className="font-display text-[30px] font-semibold leading-[1.2] tracking-[-0.035em] sm:text-[40px]">For you</h1>
        <p className="mt-3 max-w-[62ch] text-[16px] leading-7 text-muted">
          No account needed. Your choices are kept only in this browser and are never sent to us.{" "}
          <Link href="/privacy#privacy-for-you" className="text-accent underline underline-offset-2">Privacy</Link>
        </p>
      </header>
      <ReaderDesk />
    </div>
  );
}
