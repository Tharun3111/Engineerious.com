"use client";

import Link from "next/link";
import { useState, type ReactNode, type TouchEvent } from "react";

import { DateLeaf } from "@/components/DateLeaf";
import { AiLabel } from "@/components/Explanation";
import { useChange } from "@/components/ReaderChoices";
import { TopicTags } from "@/components/TopicTags";
import { useReader } from "@/components/useReader";
import { freshness, noteFor, type CalendarStory } from "@/lib/calendar";
import { mainTopic, topicsOf } from "@/lib/day-topics";
import { togglePunch } from "@/lib/reader";
import { getRole, type RoleSlug } from "@/lib/roles";
import { longDate } from "@/lib/time";

/** A sideways swipe, not a slanted scroll. */
const SWIPE = 70;

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });

export type Sheet = { date: string; stories: readonly CalendarStory[]; role: RoleSlug };

function Step({ to, onChange, children }: { to: string | undefined; onChange: (date: string) => void; children: ReactNode }) {
  // Not `disabled`: at the first and last day that would drop the keyboard's place on the page.
  return <button type="button" aria-disabled={!to} onClick={() => to && onChange(to)} className="btn btn-secondary btn-sm">{children}</button>;
}

/** One day for one kind of reader: the story to know, then two more. */
export function DaySheet({ sheet: { date, stories, role }, dates, today, onChange, headingLevel: Heading = "h3", week, id }: {
  sheet: Sheet;
  /** Days that can be opened, oldest first. */
  dates: readonly string[];
  /** Today where the reader is. */
  today: string;
  onChange: (date: string) => void;
  headingLevel?: "h2" | "h3";
  /** Another way to move between days. It takes the place of the two buttons. */
  week?: ReactNode;
  id?: string;
}) {
  const [opened] = useState({ date, role });
  const [touch, setTouch] = useState({ x: 0, y: 0 });
  const read = useReader().punched.some((punch) => punch.date === date);
  const { change, warning } = useChange();
  const moved = date !== opened.date || role !== opened.role;
  const place = dates.indexOf(date);
  const earlier = place > 0 ? dates[place - 1] : undefined;
  const later = place >= 0 ? dates[place + 1] : undefined;
  const [first, ...others] = stories;
  const note = first && noteFor(first, role);

  const swipe = (event: TouchEvent) => {
    const { clientX, clientY } = event.changedTouches[0];
    const across = clientX - touch.x;
    if (Math.abs(across) < SWIPE || Math.abs(across) < 2 * Math.abs(clientY - touch.y)) return;
    const to = across < 0 ? later : earlier;
    if (to) onChange(to);
  };

  return (
    <div id={id} className="card sheet" onTouchStart={(event) => setTouch({ x: event.touches[0].clientX, y: event.touches[0].clientY })} onTouchEnd={swipe}>
      <div className="sheet-head">
        <DateLeaf date={date} topics={topicsOf(stories)} />
        <div className="sheet-date">
          <p className="text-[18px] font-semibold leading-6"><time dateTime={date}>{weekday.format(new Date(date))}, {longDate(date)}</time></p>
          {!later && <p className="text-[14px] leading-5 text-muted">{freshness(date, today)}</p>}
        </div>
        {!week && (
          <div className="sheet-nav">
            <Step to={earlier} onChange={onChange}>Day before</Step>
            <Step to={later} onChange={onChange}>Day after</Step>
          </div>
        )}
      </div>
      {week}
      {/* A new key replays the fade, which is how a reader sees that the choice did something. */}
      <div key={`${date} ${role}`} className={moved ? "sheet-body swap" : "sheet-body"}>
        {first ? (
          <>
            <div className="flex min-w-0 flex-col items-start">
              <TopicTags topics={first.topics.slice(0, 1)} />
              <p className="mt-3 text-[14px] font-medium text-muted">For {getRole(role).readers}, the one to know</p>
              <Heading className="sheet-story font-display mt-1 text-pretty">
                <Link href={`/news/${first.slug}`} className="hover:text-accent">{first.title}</Link>
              </Heading>
              {note && <p className="mt-3 max-w-[58ch] text-[16px] leading-7 sm:text-[18px]">{note}</p>}
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
                {note && <AiLabel />}
                <span>{!note && "Headline as published. "}Reported by {first.publishers} {first.publishers === 1 ? "publisher" : "publishers"}</span>
              </p>
              <button type="button" aria-pressed={read} onClick={() => change((reader) => togglePunch(reader, { date, role }))} className="btn btn-secondary btn-sm mt-5">
                {read ? "Day marked as read" : "Mark day as read"}
              </button>
              {warning}
            </div>
            {others.length > 0 && (
              <div className="sheet-more min-w-0">
                <p id={`${id ?? "day"}-more`} className="text-[14px] font-semibold text-muted">Also that day</p>
                <ul aria-labelledby={`${id ?? "day"}-more`} className="mt-2 divide-y divide-rule">
                  {others.map((story) => (
                    <li key={story.id} data-topic={mainTopic(story.topics)} className="flex gap-3 py-3">
                      <span aria-hidden="true" className="topic-dot mt-[9px]" />
                      <Link href={`/news/${story.slug}`} className="text-[16px] font-medium leading-6 hover:text-accent hover:underline">{story.title}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p className="text-[16px] leading-7 text-muted">No stories for this day yet.</p>
        )}
      </div>
      <p role="status" className="sr-only">{moved && `${longDate(date)}: ${first?.title ?? "no stories"}`}</p>
    </div>
  );
}
