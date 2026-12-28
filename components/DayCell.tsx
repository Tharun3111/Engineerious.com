import type { CalendarStory } from "@/lib/calendar";
import { topicsOf } from "@/lib/day-topics";
import { longDate } from "@/lib/time";

/** One day of the month: its stories, or why there are none. */
export function DayCell({ date, today, began, stories, open, read, onOpen }: {
  date: string;
  today: string;
  /** The first day with news, when this month has it. */
  began: string | null;
  stories: readonly CalendarStory[];
  open: boolean;
  read: boolean;
  onOpen: (date: string) => void;
}) {
  const number = Number(date.slice(-2));
  const isToday = date === today || undefined;
  const [top] = stories;
  if (!top) {
    const why = isToday ? "Today" : date > today ? "" : began && date < began ? "Before we began" : "No stories";
    return (
      <div data-today={isToday} className="cal-cell cal-empty">
        <span className="sr-only">{longDate(date)}</span>
        <span aria-hidden="true" className="text-[16px] font-medium">{number}</span>
        <span className="cal-note">{why}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      data-today={isToday}
      aria-pressed={open}
      aria-label={`${longDate(date)}${isToday ? ", today" : ""}: ${top.title}${read ? ", marked as read" : ""}`}
      onClick={() => onOpen(date)}
      className="cal-cell"
    >
      <span aria-hidden="true" className="cal-day">
        {number}
        <span className="flex gap-1">{topicsOf(stories).map((topic) => <span key={topic} data-topic={topic} className="topic-dot" />)}</span>
      </span>
      <span aria-hidden="true" className="cal-title">{top.title}</span>
      {read && <span aria-hidden="true" className="cal-read">✓</span>}
      {(isToday || read) && <span aria-hidden="true" className="cal-note">{[isToday && "Today", read && "Read"].filter(Boolean).join(", ")}</span>}
    </button>
  );
}
