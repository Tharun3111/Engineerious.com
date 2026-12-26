"use client";

import Link from "next/link";
import { useState } from "react";

import { DaySheet } from "@/components/DaySheet";
import { RoleTabs } from "@/components/RoleTabs";
import { useCalendarRole } from "@/components/useCalendarRole";
import { activeDates, storiesOn, type CalendarData } from "@/lib/calendar";

const TORN_ON_ARRIVAL = 3;

/** The newest days of the calendar, on the home page. */
export function HeroCalendar({ calendar }: { calendar: CalendarData }) {
  const role = useCalendarRole();
  const [chosen, setChosen] = useState<string | null>(null);
  const dates = activeDates(calendar, role);
  const newest = dates[dates.length - 1];
  const date = chosen ?? newest;
  return (
    <div>
      <RoleTabs label="Show the calendar for" />
      <div className="mt-5">
        <DaySheet
          sheet={{ date, stories: storiesOn(calendar, date, role), role }}
          dates={dates}
          onChange={setChosen}
          headingLevel="h2"
          arrive={dates.slice(-1 - TORN_ON_ARRIVAL, -1).map((day) => ({ date: day, topic: storiesOn(calendar, day, role)[0].topics[0] }))}
          footer={<Link href="/calendar" className="hidden min-h-11 items-center text-[14.5px] font-semibold underline underline-offset-4 min-[420px]:inline-flex">Whole month</Link>}
        />
      </div>
    </div>
  );
}
