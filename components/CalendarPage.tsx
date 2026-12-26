import Link from "next/link";

import { CalendarSubscribe } from "@/components/CalendarSubscribe";
import { CatchUp } from "@/components/CatchUp";
import { NewsCalendar } from "@/components/NewsCalendar";
import { FIRST_MONTH, shiftMonth, type CalendarData } from "@/lib/calendar";
import { env } from "@/lib/env";
import { longDate } from "@/lib/time";

export const monthName = (month: string): string => longDate(`${month}-01`).replace(" 1,", "");

/** The rolling calendar when `month` is null, otherwise one month of it. */
export function CalendarPage({ calendar, error, month }: { calendar: CalendarData; error: string | null; month: string | null }) {
  const current = calendar.today.slice(0, 7);
  const earlier = month ? shiftMonth(month, -1) : current;
  const later = month && month < current ? shiftMonth(month, 1) : null;
  const empty = calendar.stories.length === 0;
  return (
    <div className="pt-10 sm:pt-14">
      <header className="mb-8">
        <h1 className="font-display max-w-[18ch] text-balance text-[36px] leading-[1.04] sm:text-[56px]">
          {month ? `AI news in ${monthName(month)}` : "The AI news you should not miss"}
        </h1>
        <p className="mt-4 max-w-[58ch] text-[17px] leading-7 text-muted">
          Each day shows the story that matters most for your role, chosen by a formula from who reported it and what it is about. Pick a day to read it.
        </p>
      </header>

      {empty ? (
        <div data-feed-state={error ? "error" : "empty"} role={error ? "alert" : undefined} className="card p-6">
          <p className="font-semibold">{error ? "The calendar could not load" : "No stories here yet"}</p>
          <p className="mt-1 text-[15px] text-muted">{error ? "Refresh the page, or try again in a few minutes." : "Days fill in after the next news update."}</p>
        </div>
      ) : (
        <div data-feed-state="ok">
          <NewsCalendar calendar={calendar} />
        </div>
      )}

      <nav aria-label="Months" className="mt-8 flex flex-wrap gap-3">
        {earlier >= FIRST_MONTH && <Link href={`/calendar/${earlier}`} className="btn btn-secondary btn-sm">{month ? `← ${monthName(earlier)}` : `All of ${monthName(earlier)}`}</Link>}
        {month && <Link href="/calendar" className="btn btn-secondary btn-sm">Latest</Link>}
        {later && <Link href={`/calendar/${later}`} className="btn btn-secondary btn-sm">{monthName(later)} →</Link>}
      </nav>

      {!month && !empty && <div className="full-bleed mt-14 sm:mt-20"><CatchUp calendar={calendar} /></div>}
      <div className="mt-14 sm:mt-20"><CalendarSubscribe site={env.siteUrl.replace(/\/$/, "")} /></div>
    </div>
  );
}
