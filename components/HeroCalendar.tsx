"use client";

import Link from "next/link";
import { useState } from "react";

import { DaySheet } from "@/components/DaySheet";
import { RoleTabs } from "@/components/RoleTabs";
import { useCalendarRole } from "@/components/useCalendarRole";
import { useReader } from "@/components/useReader";
import { useToday } from "@/components/useToday";
import { activeDates, storiesOn, type CalendarData } from "@/lib/calendar";
import { mainTopic } from "@/lib/day-topics";
import { getRole } from "@/lib/roles";
import { longDate } from "@/lib/time";

const WEEK = 7;
const shortDay = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });

/** The newest day of news for the reader's job, with the week it belongs to. */
export function HeroCalendar({ calendar }: { calendar: CalendarData }) {
  const role = useCalendarRole();
  const { punched } = useReader();
  const today = useToday(calendar.today);
  const [chosen, setChosen] = useState<string | null>(null);
  const dates = activeDates(calendar, role);
  const date = chosen ?? dates[dates.length - 1];

  // Tomorrow, for a reader west of the server, unless its news is already here.
  const days = calendar.days.filter((day) => day.date <= today || dates.includes(day.date)).slice(-WEEK);

  const week = (
    <ol aria-label="Past week" className="week">
      {days.map((day) => {
        const [top] = storiesOn(calendar, day.date, role);
        const name = <span aria-hidden="true">{day.date === today ? "Today" : shortDay.format(new Date(day.date))}</span>;
        const number = Number(day.date.slice(-2));
        return (
          <li key={day.date}>
            {top ? (
              <button
                type="button"
                aria-pressed={day.date === date}
                aria-label={`${longDate(day.date)}: ${top.title}${punched.some((punch) => punch.date === day.date) ? ", marked as read" : ""}`}
                onClick={() => setChosen(day.date)}
                data-topic={mainTopic(top.topics)}
                className="week-day"
              >
                {name}
                <strong><span className="topic-dot" />{number}</strong>
              </button>
            ) : (
              <div className="week-day">
                {name}
                <span className="sr-only">{longDate(day.date)}: no stories</span>
                <span aria-hidden="true">{number}</span>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <RoleTabs label="Show the calendar for" />
        <p className="text-[16px] leading-6 text-muted">
          {getRole(role).intro} <Link href="/calendar" className="text-accent underline underline-offset-2">Full calendar</Link>
        </p>
      </div>
      <DaySheet sheet={{ date, stories: storiesOn(calendar, date, role), role }} dates={dates} today={today} onChange={setChosen} headingLevel="h2" week={week} />
    </div>
  );
}
