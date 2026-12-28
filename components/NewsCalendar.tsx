"use client";

import { useSyncExternalStore } from "react";

import { DayCell } from "@/components/DayCell";
import { DaySheet } from "@/components/DaySheet";
import { RoleTabs } from "@/components/RoleTabs";
import { TopicTags } from "@/components/TopicTags";
import { useCalendarRole } from "@/components/useCalendarRole";
import { useReader } from "@/components/useReader";
import { useToday } from "@/components/useToday";
import { activeDates, leadingBlanks, storiesOn, type CalendarData } from "@/lib/calendar";
import { topicsOf } from "@/lib/day-topics";
import { STORY_TOPICS } from "@/lib/story-topics";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The open day is in the address after "#", so it can be shared. That part of an address is never sent to a server. */
const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
function openDay(date: string) {
  window.history.replaceState(window.history.state, "", `#${date}`);
  window.dispatchEvent(new Event("hashchange"));
}
const SHEET = "day-sheet";
/** On a phone the sheet is below the month, so a tap has to bring it into view. Beside it, nothing moves. */
function openFromWall(date: string) {
  openDay(date);
  document.getElementById(SHEET)!.scrollIntoView({ block: "nearest" });
}

export function NewsCalendar({ calendar }: { calendar: CalendarData }) {
  const role = useCalendarRole();
  const { punched } = useReader();
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => "");
  const dates = activeDates(calendar, role);
  const date = dates.includes(hash) ? hash : dates[dates.length - 1];
  const { days, began } = calendar;
  const today = useToday(calendar.today);
  const shown = new Set(dates.flatMap((day) => topicsOf(storiesOn(calendar, day, role))));

  return (
    <div>
      <RoleTabs label="Show the calendar for" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-start xl:gap-12">
        <div>
          <div aria-hidden="true" className="cal-grid mb-2 text-[14px] font-semibold text-muted max-md:text-center">
            {WEEKDAYS.map((name) => (
              <span key={name}><span className="lg:hidden">{name[0]}</span><span className="hidden lg:inline">{name.slice(0, 3)}</span></span>
            ))}
          </div>
          <ol className="cal-grid" aria-label="Days">
            {days.map((day, index) => {
              const place = index === 0 ? { gridColumnStart: leadingBlanks(day.date) + 1 } : undefined;
              return (
                <li key={day.date} style={place}>
                  <DayCell
                    date={day.date}
                    today={today}
                    began={began}
                    stories={storiesOn(calendar, day.date, role)}
                    open={day.date === date}
                    read={punched.some((punch) => punch.date === day.date)}
                    onOpen={openFromWall}
                  />
                </li>
              );
            })}
          </ol>
          <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px] text-muted">
            <span>The dots show what each day&rsquo;s news is about:</span>
            <TopicTags topics={STORY_TOPICS.map(({ slug }) => slug).filter((slug) => shown.has(slug))} />
          </div>
        </div>
        <div className="lg:sticky lg:top-24">
          <DaySheet id={SHEET} sheet={{ date, stories: storiesOn(calendar, date, role), role }} dates={dates} today={today} onChange={openDay} headingLevel="h2" />
        </div>
      </div>
    </div>
  );
}
