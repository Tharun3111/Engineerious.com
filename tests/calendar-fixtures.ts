import { buildDays, coverageBegan, PICKS_PER_DAY, rankForRole, type CalendarData, type CalendarStory, type DateRange } from "@/lib/calendar";
import { ROLES } from "@/lib/roles";

export function makeCalendarStory(id: number, date: string, overrides: Partial<CalendarStory> = {}): CalendarStory {
  return { id, slug: `story-${id}-01234567`, title: `Story ${id}`, topics: [], publishers: 1, weight: 1, date, explained: false, notes: {}, ...overrides };
}

/** A calendar holding only what its days show, as the real one does. */
export function makeCalendar(range: DateRange, today: string, stories: CalendarStory[]): CalendarData {
  const shown = stories.filter((story) => ROLES.some(({ slug }) => rankForRole(stories.filter(({ date }) => date === story.date), slug, PICKS_PER_DAY).includes(story)));
  const days = buildDays(range, stories);
  return { today, began: coverageBegan(days), days, stories: shown };
}
