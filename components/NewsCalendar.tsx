"use client";

import { useSyncExternalStore } from "react";

import { DaySheet } from "@/components/DaySheet";
import { RoleTabs } from "@/components/RoleTabs";
import { TopicTags } from "@/components/TopicTags";
import { useCalendarRole } from "@/components/useCalendarRole";
import { activeDates, leadingBlanks, storiesOn, type CalendarData } from "@/lib/calendar";
import { STORY_TOPICS } from "@/lib/story-topics";
import { longDate } from "@/lib/time";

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

export function NewsCalendar({ calendar }: { calendar: CalendarData }) {
  const role = useCalendarRole();
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => "");
  const dates = activeDates(calendar, role);
  const date = dates.includes(hash) ? hash : dates[dates.length - 1];
  const { days, today } = calendar;
  const leading = new Set(dates.map((day) => storiesOn(calendar, day, role)[0].topics[0]));

  return (
    <div>
      <RoleTabs label="Show the calendar for" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)] lg:items-start xl:gap-12">
        <div>
          <div aria-hidden="true" className="cal-grid mb-2 text-center text-[13px] font-semibold text-muted">
            {WEEKDAYS.map((name) => (
              <span key={name}><span className="lg:hidden">{name[0]}</span><span className="hidden lg:inline">{name.slice(0, 3)}</span></span>
            ))}
          </div>
          <ol className="cal-grid" key={role} aria-label="Days">
            {days.map((day, index) => {
              const top = storiesOn(calendar, day.date, role)[0];
              const place = index === 0 ? { gridColumnStart: leadingBlanks(day.date) + 1 } : undefined;
              const number = Number(day.date.slice(-2));
              // Naming the month where it starts keeps five weeks readable across two months.
              const label = number === 1 || index === 0 ? longDate(day.date).split(" ")[0].slice(0, 3) : null;
              const face = <span className="cal-number">{label && <span className="mr-1 hidden sm:inline">{label}</span>}{number}</span>;
              return (
                <li key={day.date} style={{ ...place, "--i": index } as React.CSSProperties} className="cal-rise">
                  {top ? (
                    <button
                      type="button"
                      data-topic={top.topics[0]}
                      data-today={day.date === today || undefined}
                      aria-pressed={day.date === date}
                      aria-label={`${longDate(day.date)}: ${top.title}`}
                      onClick={() => openDay(day.date)}
                      className="cal-cell"
                    >
                      {face}
                      <span aria-hidden="true" className="cal-title">{top.title}</span>
                    </button>
                  ) : (
                    <div data-today={day.date === today || undefined} className="cal-cell cal-empty">{face}</div>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[14.5px] text-muted">
            <span>Colors show the topic:</span>
            <TopicTags topics={STORY_TOPICS.map(({ slug }) => slug).filter((slug) => leading.has(slug))} />
          </div>
        </div>
        <div className="lg:sticky lg:top-6">
          <DaySheet sheet={{ date, stories: storiesOn(calendar, date, role), role }} dates={dates} onChange={openDay} headingLevel="h2" />
        </div>
      </div>
    </div>
  );
}
