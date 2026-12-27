import { FlatNumber, ScoredNumber } from "@/components/CutNumber";
import { RoleShape } from "@/components/RoleShape";
import type { CalendarStory } from "@/lib/calendar";
import { cutFor } from "@/lib/day-paper";
import type { RoleSlug } from "@/lib/roles";
import { longDate } from "@/lib/time";

/** One day on the wall: a small cut sheet, an empty square, or a day that has not come. */
export function DayCell({ date, today, stories, open, punch, onOpen }: {
  date: string;
  today: string;
  stories: readonly CalendarStory[];
  open: boolean;
  /** The role whose punch marked it as read. */
  punch?: RoleSlug;
  onOpen: (date: string) => void;
}) {
  const number = Number(date.slice(-2));
  const isToday = date === today || undefined;
  const [top] = stories;
  if (!top) {
    return (
      <div data-today={isToday} className="cal-cell cal-empty">
        <span className="sr-only">{longDate(date)}</span>
        {date < today ? <span aria-hidden="true" className="text-[16px] font-medium">{number}</span> : <ScoredNumber value={number} />}
        <span className="cal-note">{isToday ? "Today" : date < today ? "No stories" : ""}</span>
      </div>
    );
  }
  const { paper, inside } = cutFor(stories);
  return (
    <button
      type="button"
      data-topic={paper}
      data-today={isToday}
      aria-pressed={open}
      aria-label={`${longDate(date)}: ${top.title}${punch ? ", punched as read" : ""}`}
      onClick={() => onOpen(date)}
      className="cal-cell paper"
    >
      <FlatNumber value={number} inside={inside} paper={paper} />
      <span aria-hidden="true" className="cal-title">{top.title}</span>
      {punch && <RoleShape role={punch} className="cal-punch" />}
    </button>
  );
}
