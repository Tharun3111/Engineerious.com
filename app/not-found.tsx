import Link from "next/link";

import { CutNumber } from "@/components/CutNumber";
import { PageHead } from "@/components/PageHead";

export default function NotFound() {
  return (
    <PageHead aside={<CutNumber value={404} inside={["policy", "security", "tools"]} />}>
      <h1 className="font-display">This sheet has been torn off</h1>
      <p className="mt-4 max-w-[44ch] text-[18px] leading-7 text-muted">
        The page doesn&rsquo;t exist or isn&rsquo;t public yet. Today&rsquo;s news is still on the wall.
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link href="/news" className="btn btn-primary">See AI news</Link>
        <Link href="/calendar" className="btn btn-secondary">Open the calendar</Link>
        <Link href="/" className="btn btn-secondary">Go to the home page</Link>
      </div>
    </PageHead>
  );
}
