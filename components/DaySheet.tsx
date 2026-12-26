"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { AiLabel } from "@/components/Explanation";
import { noteFor, type CalendarStory } from "@/lib/calendar";
import { getRole, type RoleSlug } from "@/lib/roles";

const part = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(date));

type Sheet = { date: string; stories: readonly CalendarStory[]; role: RoleSlug };

/** One day, as a page of a tear-off calendar: the story to know, then two more. */
function SheetPage({ date, stories, role, headingLevel: Heading = "h3" }: Sheet & { headingLevel?: "h2" | "h3" }) {
  const [first, ...others] = stories;
  const note = first && noteFor(first, role);
  return (
    <div className="sheet" data-topic={first?.topics[0]}>
      <p className="sheet-head">
        <span>{part(date, { weekday: "long" })}</span>
        <span>{part(date, { month: "long", year: "numeric" })}</span>
      </p>
      <div className="sheet-body">
        <p className="sheet-day">
          <time dateTime={date}>{part(date, { day: "numeric" })}</time>
        </p>
        {first ? (
          <>
            <p className="text-[14px] font-semibold text-muted">For {getRole(role).readers}, the one to know</p>
            <Heading className="font-display mt-1.5 text-pretty text-[21px] leading-[1.22]">
              <Link href={`/news/${first.slug}`} className="hover:text-accent">{first.title}</Link>
            </Heading>
            {note && (
              <>
                <p className="mt-2.5 text-[15.5px] leading-[1.6]">{note}</p>
                <p className="mt-2.5"><AiLabel /></p>
              </>
            )}
            {others.length > 0 && (
              <ul aria-label="Also that day" className="mt-4 border-t border-rule">
                {others.map((story) => (
                  <li key={story.id} data-topic={story.topics[0]} className="topic-line border-b border-rule last:border-b-0">
                    <Link href={`/news/${story.slug}`} className="block py-2.5 text-[15px] font-medium leading-snug hover:text-accent">{story.title}</Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="text-[15.5px] leading-7 text-muted">No stories for this day yet.</p>
        )}
      </div>
    </div>
  );
}

/**
 * The sheets behind and in front of the current one. Moving forward tears the old day
 * off; moving back lays the earlier day on top again. Moving is instant for readers who
 * ask for less motion (see globals.css).
 */
export function DaySheet({ sheet, dates, onChange, headingLevel, arrive = [], footer }: {
  sheet: Sheet;
  /** Days that can be opened, oldest first. */
  dates: readonly string[];
  onChange: (date: string) => void;
  headingLevel?: "h2" | "h3";
  /** Earlier days that tear away as the page opens. */
  arrive?: readonly { date: string; topic?: string }[];
  footer?: ReactNode;
}) {
  const [shown, setShown] = useState(sheet);
  const [move, setMove] = useState<{ from: Sheet; forward: boolean } | null>(null);
  if (shown.date !== sheet.date) {
    setShown(sheet);
    setMove({ from: shown, forward: sheet.date > shown.date });
  }
  const place = dates.indexOf(sheet.date);
  const earlier = place > 0 ? dates[place - 1] : undefined;
  const later = place >= 0 ? dates[place + 1] : undefined;

  return (
    <div>
      <div className="sheet-stack">
        <div key={sheet.date} className={move && !move.forward ? "sheet-lay" : undefined}>
          <SheetPage {...sheet} headingLevel={headingLevel} />
        </div>
        {move?.forward && (
          <div aria-hidden="true" inert className="sheet-tear" onAnimationEnd={() => setMove(null)}>
            <SheetPage {...move.from} />
          </div>
        )}
        {arrive.map(({ date, topic }, index) => (
          <div key={date} aria-hidden="true" className="sheet-arrive" style={{ zIndex: arrive.length - index + 1, animationDelay: `${350 + index * 170}ms` }}>
            <div className="sheet h-full" data-topic={topic}>
              <p className="sheet-head"><span>{part(date, { weekday: "long" })}</span></p>
              <div className="sheet-body"><p className="sheet-day">{part(date, { day: "numeric" })}</p></div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-7 flex items-center justify-between gap-3">
        <button type="button" disabled={!earlier} onClick={() => earlier && onChange(earlier)} className="btn btn-sheet btn-sm">← Day before</button>
        {footer}
        <button type="button" disabled={!later} onClick={() => later && onChange(later)} className="btn btn-sheet btn-sm">Day after →</button>
      </div>
    </div>
  );
}
