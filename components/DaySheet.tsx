"use client";

import Link from "next/link";
import { useState, type ReactNode, type TouchEvent } from "react";

import { CutNumber } from "@/components/CutNumber";
import { AiLabel } from "@/components/Explanation";
import { useChange } from "@/components/ReaderChoices";
import { RoleShape } from "@/components/RoleShape";
import { useReader } from "@/components/useReader";
import { daysBetween, noteFor, type CalendarStory } from "@/lib/calendar";
import { cutFor } from "@/lib/day-paper";
import { togglePunch } from "@/lib/reader";
import { getRole, type RoleSlug } from "@/lib/roles";
import { markSheetSeen } from "@/lib/theme";
import { longDate } from "@/lib/time";

const part = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(date));

/** A title longer than this is set a size smaller. */
const LONG_TITLE = 72;
/** A sideways swipe, not a slanted scroll. */
const SWIPE = 70;

export type Sheet = { date: string; stories: readonly CalendarStory[]; role: RoleSlug };

/** One day: its date cut through the paper, the story to know, then two more. */
function SheetPage({ sheet: { date, stories, role }, headingLevel: Heading = "h3", top, bar, punch }: {
  sheet: Sheet;
  headingLevel?: "h2" | "h3";
  top?: ReactNode;
  bar?: ReactNode;
  punch?: ReactNode;
}) {
  const [first, ...others] = stories;
  const note = first && noteFor(first, role);
  const { paper, inside } = cutFor(stories);
  return (
    <div className="sheet hung paper" data-topic={paper}>
      {top && <div className="sheet-top">{top}</div>}
      <div className="sheet-day">
        <div className="sheet-number"><CutNumber value={Number(date.slice(-2))} inside={inside} /></div>
        <div className="sheet-tale">
          <p className="sheet-date">
            <time dateTime={date}>
              <span className="sr-only">{part(date, { dateStyle: "full" })}</span>
              <span aria-hidden="true">{part(date, { weekday: "long" })}<br /><span className="font-medium">{part(date, { month: "long", year: "numeric" })}</span></span>
            </time>
          </p>
          {punch}
          {first ? (
            <>
              <p className="mt-2 text-[16px] font-medium">For {getRole(role).readers}, the one to know</p>
              <Heading className={`sheet-story font-display mt-1.5 text-pretty ${first.title.length > LONG_TITLE ? "long" : ""}`}>
                <Link href={`/news/${first.slug}`} className="hover:text-accent">{first.title}</Link>
              </Heading>
              {note && <p className="mt-3 max-w-[58ch] text-[16px] leading-[1.5] sm:text-[18px]">{note}</p>}
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[16px]">
                {note && <AiLabel />}
                <span>Reported by {first.publishers} {first.publishers === 1 ? "publisher" : "publishers"}</span>
              </p>
              {others.length > 0 && (
                <ul aria-label="Also that day" className="sheet-also">
                  {others.map((story) => (
                    <li key={story.id} data-topic={story.topics.find((topic) => topic !== paper)}>
                      <Link href={`/news/${story.slug}`} className="flex min-h-11 items-center py-1 text-[16px] font-medium leading-snug hover:text-accent">{story.title}</Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="mt-2 text-[16px] leading-7">No stories for this day yet.</p>
          )}
        </div>
      </div>
      {bar && <div className="sheet-bar">{bar}</div>}
    </div>
  );
}

function Step({ to, onChange, children }: { to: string | undefined; onChange: (date: string) => void; children: ReactNode }) {
  // Not `disabled`: at the first and last day that would drop the keyboard's place on the page.
  return <button type="button" aria-disabled={!to} onClick={() => to && onChange(to)} className="btn btn-secondary">{children}</button>;
}

/**
 * The top sheet of the pad. Moving forward tears it off at the perforation; moving back
 * lays the earlier day on top again. Both are instant for readers who ask for less motion.
 */
export function DaySheet({ sheet, dates, onChange, headingLevel, title, tabs, arrive, id }: {
  sheet: Sheet;
  /** Days that can be opened, oldest first. */
  dates: readonly string[];
  onChange: (date: string) => void;
  headingLevel?: "h2" | "h3";
  /** The page's own heading, when the sheet is the top of the page. */
  title?: string;
  tabs?: ReactNode;
  /** The day before, torn off as the page opens on the first visit of the day. */
  arrive?: Sheet;
  id?: string;
}) {
  const { date, role } = sheet;
  const [shown, setShown] = useState(sheet);
  const [move, setMove] = useState<{ from: Sheet; forward: boolean } | null>(null);
  const [moved, setMoved] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [touch, setTouch] = useState({ x: 0, y: 0 });
  const punched = useReader().punched.find((punch) => punch.date === date);
  const { change, warning } = useChange();
  if (shown.date !== date || shown.role !== role) {
    setShown(sheet);
    if (shown.date !== date) {
      setMove({ from: shown, forward: date > shown.date });
      setMoved(true);
      setDropping(false);
    }
  }
  const place = dates.indexOf(date);
  const earlier = place > 0 ? dates[place - 1] : undefined;
  const later = place >= 0 ? dates[place + 1] : undefined;
  const year = date.slice(0, 4);
  const left = daysBetween(date, `${year}-12-31`);

  const swipe = (event: TouchEvent) => {
    const { clientX, clientY } = event.changedTouches[0];
    const across = clientX - touch.x;
    if (Math.abs(across) < SWIPE || Math.abs(across) < 2 * Math.abs(clientY - touch.y)) return;
    const to = across < 0 ? later : earlier;
    if (to) onChange(to);
  };

  const heading = "sheet-title font-display max-w-[22ch] text-balance sm:max-w-none";
  const bar = (
    <>
      <Step to={earlier} onChange={onChange}>Day before</Step>
      <Step to={later} onChange={onChange}>Day after</Step>
      <button
        type="button"
        aria-pressed={Boolean(punched)}
        onClick={() => {
          setDropping(!punched);
          change((reader) => togglePunch(reader, { date, role }));
        }}
        className="btn btn-secondary"
      >
        <RoleShape role={punched?.role ?? role} className="h-4 w-4 fill-current" />
        {punched ? "Punched as read" : "Punch as read"}
      </button>
      <p className="sheet-left">{later ? "" : "Latest sheet, "}{left} {left === 1 ? "sheet" : "sheets"} left in {year}</p>
    </>
  );
  const hole = punched && (
    <>
      <RoleShape role={punched.role} className="punch-hole" />
      {dropping && <RoleShape role={punched.role} className="punch-hole punch-piece" onAnimationEnd={() => setDropping(false)} />}
    </>
  );
  // A sheet on its way off looks the same but cannot be used or read out.
  const loose = (from: Sheet) => <SheetPage sheet={from} top={title && <><p className={heading}>{title}</p>{tabs}</>} bar={bar} />;

  return (
    <div id={id} className="scroll-mt-4">
      <div className="sheet-stack" onTouchStart={(event) => setTouch({ x: event.touches[0].clientX, y: event.touches[0].clientY })} onTouchEnd={swipe}>
        <div className={move && !move.forward ? "sheet-lay" : undefined} onAnimationEnd={(event) => event.target === event.currentTarget && setMove(null)}>
          <SheetPage sheet={sheet} headingLevel={headingLevel} top={title && <><h1 className={heading}>{title}</h1>{tabs}</>} bar={bar} punch={hole} />
        </div>
        {move?.forward && (
          <div key={move.from.date} aria-hidden="true" inert className="sheet-tear" onAnimationEnd={() => setMove(null)}>{loose(move.from)}</div>
        )}
        {arrive && !moved && (
          <div aria-hidden="true" inert className="sheet-arrive" onAnimationEnd={() => markSheetSeen(document.documentElement, new Date())}>{loose(arrive)}</div>
        )}
      </div>
      <p role="status" className="sr-only">{moved && `${longDate(date)}: ${sheet.stories[0]?.title ?? "no stories"}`}</p>
      {warning}
    </div>
  );
}
