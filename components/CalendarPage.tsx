import Link from "next/link";

import { CalendarSubscribe } from "@/components/CalendarSubscribe";
import { CatchUp } from "@/components/CatchUp";
import { NewsCalendar } from "@/components/NewsCalendar";
import { PageHead } from "@/components/PageHead";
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
    <div>
      <PageHead>
        <h1 className="font-display">{month ? `AI news in ${monthName(month)}` : "The AI news you should not miss"}</h1>
        <p className="mt-4 max-w-[58ch] text-[18px] leading-7 text-muted">
          Each day shows the story that matters most for your role, chosen by a formula from who reported it and what it is about. Pick a day to read it.
          {calendar.began && ` The calendar began on ${longDate(calendar.began)}.`}
        </p>
      </PageHead>
      {empty ? (
        <div data-feed-state={error ? "error" : "empty"} role={error ? "alert" : undefined} className="card mt-8 p-6">
          <p className="font-semibold">{error ? "The calendar could not load" : "No stories here yet"}</p>
          <p className="mt-1 text-[16px] text-muted">{error ? "Refresh the page, or try again in a few minutes." : "Days fill in after the next news update."}</p>
        </div>
      ) : (
        <div data-feed-state="ok" className="mt-8 sm:mt-10">
          <NewsCalendar calendar={calendar} />
        </div>
      )}

      <nav aria-label="Months" className="mt-8 flex flex-wrap gap-3">
        {earlier >= FIRST_MONTH && <Link href={`/calendar/${earlier}`} className="btn btn-secondary btn-sm">{month ? `${monthName(earlier)}` : `All of ${monthName(earlier)}`}</Link>}
        {month && <Link href="/calendar" className="btn btn-secondary btn-sm">Latest</Link>}
        {later && <Link href={`/calendar/${later}`} className="btn btn-secondary btn-sm">{monthName(later)}</Link>}
      </nav>

      {!month && !empty && <div className="mt-14 sm:mt-24"><CatchUp calendar={calendar} /></div>}
      <div id="subscribe" className="mt-14 sm:mt-24"><CalendarSubscribe site={env.siteUrl.replace(/\/$/, "")} /></div>
    </div>
  );
}
