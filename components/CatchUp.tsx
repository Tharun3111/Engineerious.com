"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

import { TopicTags } from "@/components/TopicTags";
import { useCalendarRole } from "@/components/useCalendarRole";
import { catchUp, daysBetween, noteFor, type CalendarData } from "@/lib/calendar";
import { getRole } from "@/lib/roles";
import { longDate } from "@/lib/time";
import { lastVisitBefore } from "@/lib/visits";

const STORIES = 5;
const WEEK = 7;
const MONTH = 28;

const never = () => () => undefined;

/** The most important stories since the reader was last here, or over a period they pick. */
export function CatchUp({ calendar }: { calendar: CalendarData }) {
  const role = useCalendarRole();
  const [chosen, setChosen] = useState<number | null>(null);
  const last = useSyncExternalStore(never, () => lastVisitBefore({ getItem: (key) => localStorage.getItem(key) }, calendar.today), () => null);
  const away = last ? daysBetween(last, calendar.today) : 0;
  // One day away is an ordinary visit, and beyond a month the calendar here has nothing more to add.
  const sinceVisit = away > 1 && away < MONTH && away !== WEEK ? away : null;
  const days = chosen ?? sinceVisit ?? WEEK;
  const options = [...(sinceVisit ? [{ days: sinceVisit, label: "Since my last visit" }] : []), { days: WEEK, label: "Past week" }, { days: MONTH, label: "Past 4 weeks" }];
  const stories = catchUp(calendar, role, days, STORIES);

  return (
    <section aria-labelledby="catch-up-title" className="field-band py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="catch-up-title" className="font-display max-w-[20ch] text-balance text-[30px] leading-[1.08] sm:text-[42px]">
          {sinceVisit ? `You were last here ${sinceVisit} days ago` : "Been away? Start with these"}
        </h2>
        <p className="mt-3 max-w-[56ch] text-[17px] leading-7 text-field-muted">The stories {getRole(role).readers} should not have missed.</p>
        <div role="group" aria-label="How long were you away?" className="role-tabs mt-6">
          {options.map((option) => (
            <button key={option.days} type="button" aria-pressed={option.days === days} onClick={() => setChosen(option.days)}>{option.label}</button>
          ))}
        </div>
        {stories.length === 0 ? (
          <p className="mt-8 text-[17px]">No stories in that time. Pick a longer one.</p>
        ) : (
          <ol className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-6">
            {stories.map((story, index) => {
              const note = noteFor(story, role);
              return (
                <li key={story.id} className={index < 2 ? "lg:col-span-3" : "lg:col-span-2"}>
                  <article className="card card-hover relative flex h-full flex-col p-5 text-fg">
                    <h3 className={`font-display text-pretty leading-[1.25] ${index < 2 ? "text-[22px]" : "text-[18px]"}`}>
                      <Link href={`/news/${story.slug}`} className="after:absolute after:inset-0 after:content-[''] hover:text-accent">{story.title}</Link>
                    </h3>
                    {note && index < 2 && <p className="mt-2.5 text-[15px] leading-[1.6] text-muted">{note} <span className="font-medium">(AI-generated)</span></p>}
                    <div className="mt-auto pt-4">
                      <TopicTags topics={story.topics.slice(0, 1)} />
                      <p className="mt-2 text-[14px] text-muted">
                        <time dateTime={story.date}>{longDate(story.date)}</time>
                        {story.publishers > 1 && `, ${story.publishers} publishers`}
                      </p>
                    </div>
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
