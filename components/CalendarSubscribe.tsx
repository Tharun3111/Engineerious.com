"use client";

import { useState } from "react";

import { RoleTabs } from "@/components/RoleTabs";
import { useCalendarRole } from "@/components/useCalendarRole";
import { calendarLinks, RHYTHMS, type Rhythm } from "@/lib/calendar-feeds";

/** Puts the news where people already look every day, so nobody has to remember this site. */
export function CalendarSubscribe({ site }: { site: string }) {
  const role = useCalendarRole();
  const [rhythm, setRhythm] = useState<Rhythm>("daily");
  const { url, apps } = calendarLinks(site, role, rhythm);
  return (
    <section aria-labelledby="subscribe-calendar-title" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14">
      <div>
        <h2 id="subscribe-calendar-title" className="font-display text-balance text-[24px] leading-[1.15] sm:text-[30px]">Get your AI briefing alongside your meetings</h2>
        <p className="mt-4 max-w-[52ch] text-[18px] leading-7 text-muted">
          The news you should know shows up next to your meetings, so there is no site to remember. It is free, needs no account, and never marks you as busy.
        </p>
      </div>
      <div className="card p-5 sm:p-7">
        <p className="mb-2 text-[16px] font-semibold">I am a</p>
        <RoleTabs label="Calendar for" />
        <p className="mb-2 mt-5 text-[16px] font-semibold">Send me stories</p>
        <div role="group" aria-label="How often" className="switch">
          {RHYTHMS.map(({ slug, label }) => (
            <button key={slug} type="button" aria-pressed={slug === rhythm} onClick={() => setRhythm(slug)}>{label}</button>
          ))}
        </div>
        <p className="mt-2.5 text-[14px] text-muted">{RHYTHMS.find(({ slug }) => slug === rhythm)!.about}</p>
        <ul className="mt-5 flex flex-wrap gap-2.5">
          {apps.map(({ name, href }, index) => (
            <li key={name}>
              <a href={href} rel="noopener noreferrer" target={href.startsWith("https:") ? "_blank" : undefined} className={`btn ${index === 0 ? "btn-primary" : "btn-secondary"}`}>{name}</a>
            </li>
          ))}
        </ul>
        <p className="mt-5 max-w-[58ch] text-[14px] leading-6 text-muted">
          For another app, add this address as a subscribed calendar: <a href={url} className="text-accent underline underline-offset-2 [overflow-wrap:anywhere]">{url}</a>. Calendar apps check for new entries on their own schedule. Google can take up to a day.
        </p>
      </div>
    </section>
  );
}
