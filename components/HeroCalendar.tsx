"use client";

import Link from "next/link";
import { useState } from "react";

import { FlatNumber } from "@/components/CutNumber";
import { DayCell } from "@/components/DayCell";
import { DaySheet } from "@/components/DaySheet";
import { RoleTabs } from "@/components/RoleTabs";
import { useCalendarRole } from "@/components/useCalendarRole";
import { useReader } from "@/components/useReader";
import { activeDates, daysBetween, storiesOn, type CalendarData } from "@/lib/calendar";
import { STORY_TOPICS } from "@/lib/story-topics";

/** A thicker pad than this would push the page away. */
const MOST_EDGES = 22;
/** When the next year's pad comes into view under this one. */
const LAST_MONTH = 31;

const firstDay = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

/** The top of the home page: the newest day of the pad, what is left of the year, and the week. */
export function HeroCalendar({ calendar, title }: { calendar: CalendarData; title: string }) {
  const role = useCalendarRole();
  const { punched } = useReader();
  const [chosen, setChosen] = useState<string | null>(null);
  const { days, today } = calendar;
  const dates = activeDates(calendar, role);
  const date = chosen ?? dates[dates.length - 1];
  const before = dates[dates.length - 2];
  const sheet = (day: string) => ({ date: day, stories: storiesOn(calendar, day, role), role });
  const left = daysBetween(today, `${today.slice(0, 4)}-12-31`);
  const next = Number(today.slice(0, 4)) + 1;

  return (
    <>
      <div className="pad">
        <DaySheet
          sheet={sheet(date)}
          dates={dates}
          onChange={setChosen}
          headingLevel="h2"
          title={title}
          tabs={<RoleTabs label="Show the calendar for" />}
          arrive={before ? sheet(before) : undefined}
        />
        <div aria-hidden="true" className="pad-rest" style={{ "--left": Math.min(left, MOST_EDGES) + 1 } as React.CSSProperties} />
        {left < LAST_MONTH && (
          <div className="next-year">
            <FlatNumber value={next} paper="plain" />
            <p>{daysBetween(`${next}-01-01`, `${next + 1}-01-01`)} new sheets for {next}, none cut yet. The first is {firstDay.format(new Date(`${next}-01-01`))}.</p>
          </div>
        )}
      </div>

      <section aria-labelledby="week-title" className="mt-14 sm:mt-20">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <div>
            <h2 id="week-title" className="font-display text-[30px] leading-[1.05] sm:text-[48px]">Every day cuts its own number</h2>
            <p className="mt-3 max-w-[58ch] text-[16px] leading-7 text-muted sm:text-[18px]">
              The paper is the day&rsquo;s main topic, and the colors inside the number are its other topics. Change your role and the week changes with it.
            </p>
          </div>
          <Link href="/calendar" className="btn btn-secondary">Open the calendar</Link>
        </div>
        <ol aria-label="Past week" className="cal-grid">
          {days.map((day) => (
            <li key={day.date}>
              <DayCell
                date={day.date}
                today={today}
                stories={storiesOn(calendar, day.date, role)}
                open={day.date === date}
                punch={punched.find((punch) => punch.date === day.date)?.role}
                onOpen={setChosen}
              />
            </li>
          ))}
        </ol>
        <nav aria-label="News by topic" className="mt-5">
          <ul className="flex flex-wrap gap-2">
            {STORY_TOPICS.map(({ slug, label }) => (
              <li key={slug}>
                <Link href={`/news?topic=${slug}`} data-topic={slug} className="paper inline-flex min-h-11 items-center rounded-[3px] px-4 text-[16px] font-semibold hover:underline">{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>
    </>
  );
}
