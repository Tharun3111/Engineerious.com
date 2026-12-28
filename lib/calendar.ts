import type { StoryNotes } from "@/lib/reader-feed";
import { ROLES, getRole, type RoleSlug } from "@/lib/roles";

/**
 * What each kind of reader should know about, day by day. Shared with the browser, which
 * picks the reader's own version, so no request says who is reading.
 */
export type CalendarStory = {
  id: number;
  slug: string;
  title: string;
  topics: string[];
  publishers: number;
  weight: number;
  date: string;
  /** Whether AI notes exist for it. */
  explained: boolean;
  /** Only for the readers who are shown this story first, to keep the page small. */
  notes: Partial<StoryNotes>;
};
export type CalendarDay = { date: string; picks: Record<RoleSlug, number[]> };
/** `began` is the first day with news, when the days asked for reach back to the first month. */
export type CalendarData = { today: string; began: string | null; days: CalendarDay[]; stories: CalendarStory[] };

export type Candidate = Omit<CalendarStory, "slug" | "notes">;

export const PICKS_PER_DAY = 3;
/** The first month with stories. There is no earlier page to open. */
export const FIRST_MONTH = "2026-12";
const WEEKS_SHOWN = 5;
const DAY_MS = 86_400_000;

const ROLE_BOOST = 2;
/** A pick should say why it matters, so an explained story beats a similar one that is only a headline. */
const EXPLAINED_BOOST = 1.5;
/** A new paper leads a day only when nothing bigger happened. */
const PAPER_PENALTY = 0.4;
/** "How Acme uses our product", reported by nobody else, is a customer advert. */
const ADVERT_PENALTY = 0.5;
const ADVERT = /^(?:how|at) /i;

export const addDays = (date: string, days: number): string => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const weekday = (date: string): number => new Date(date).getUTCDay();

export type DateRange = { from: string; to: string };

/** Whole weeks, Sunday to Saturday, ending with this one. A new month never starts empty. */
export function recentWeeks(today: string): DateRange {
  const to = addDays(today, 6 - weekday(today));
  return { from: addDays(to, 1 - WEEKS_SHOWN * 7), to };
}

export function monthRange(month: string): DateRange {
  const from = `${month}-01`;
  return { from, to: addDays(`${shiftMonth(month, 1)}-01`, -1) };
}

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** A real month that has happened since the site began. */
export const isCalendarMonth = (value: string, today: string): boolean =>
  /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value) && value >= FIRST_MONTH && value <= today.slice(0, 7);

/** Blank squares before the first day, so each date falls under its weekday. */
export const leadingBlanks = (from: string): number => weekday(from);

export function rankForRole<T extends Candidate>(stories: readonly T[], role: RoleSlug, limit: number): T[] {
  const usual: readonly string[] = getRole(role).topics;
  const score = ({ topics, weight, explained, publishers, title }: T) =>
    weight *
    (topics.some((topic) => usual.includes(topic)) ? ROLE_BOOST : 1) *
    (topics.includes("research") ? PAPER_PENALTY : 1) *
    (publishers === 1 && ADVERT.test(title) ? ADVERT_PENALTY : 1) *
    (explained ? EXPLAINED_BOOST : 1);
  return [...stories].sort((a, b) => score(b) - score(a) || b.id - a.id).slice(0, limit);
}

/** The story shown first has to say what it means for the reader, so one that is explained leads whenever the day has one. */
function pickForDay(sameDay: readonly Candidate[], role: RoleSlug): Candidate[] {
  const ranked = rankForRole(sameDay, role, sameDay.length);
  const lead = ranked.find(({ explained }) => explained);
  return (lead ? [lead, ...ranked.filter((story) => story !== lead)] : ranked).slice(0, PICKS_PER_DAY);
}

/** Every day in the range, in order, with nothing picked on a day without stories. */
export function buildDays({ from, to }: DateRange, candidates: readonly Candidate[]): CalendarDay[] {
  return Array.from({ length: daysBetween(from, to) + 1 }, (_, index) => {
    const date = addDays(from, index);
    const sameDay = candidates.filter((story) => story.date === date);
    const picks = Object.fromEntries(ROLES.map(({ slug }) => [slug, pickForDay(sameDay, slug).map(({ id }) => id)])) as CalendarDay["picks"];
    return { date, picks };
  });
}

/** Drops whole weeks before the first story, so a young calendar does not open on empty squares. */
export function fromFirstStory(data: CalendarData): CalendarData {
  const first = data.days.findIndex(({ picks }) => Object.values(picks).some((ids) => ids.length > 0));
  return { ...data, days: data.days.slice(Math.floor(Math.max(first, 0) / 7) * 7) };
}

/** A day's stories for one role, the most important first. */
export function storiesOn({ days, stories }: CalendarData, date: string, role: RoleSlug): CalendarStory[] {
  const ids = days.find((day) => day.date === date)?.picks[role] ?? [];
  return ids.flatMap((id) => stories.find((story) => story.id === id) ?? []);
}

/** Days that have something to show, oldest first. */
export const activeDates = (data: CalendarData, role: RoleSlug): string[] =>
  data.days.filter(({ date }) => storiesOn(data, date, role).length > 0).map(({ date }) => date);

/** Days before the calendar began are not days without news. */
export function coverageBegan(days: readonly CalendarDay[]): string | null {
  if (days[0].date > `${FIRST_MONTH}-01`) return null;
  return days.find(({ picks }) => Object.values(picks).some((ids) => ids.length > 0))?.date ?? null;
}

/** How the newest day relates to the reader's own date. Stories are filed under their day in UTC. */
export function freshness(latest: string, today: string): string {
  if (latest === today) return "Today's news, updated through the day";
  return latest < today ? "Latest day with news. Today's stories appear once the first one arrives" : "Latest day with news. Days change at midnight UTC";
}

/** Every story picked for any role on the newest day with news. */
export function newestPicks({ days }: CalendarData): number[] {
  return days.reduce<number[]>((newest, { picks }) => {
    const ids = [...new Set(Object.values(picks).flat())];
    return ids.length > 0 ? ids : newest;
  }, []);
}

/** What mattered most from one day to another, both included. */
export function bestBetween({ stories }: CalendarData, role: RoleSlug, { from, to }: DateRange, limit: number): CalendarStory[] {
  return rankForRole(stories.filter(({ date }) => date >= from && date <= to), role, limit);
}

/** What mattered most over the last `days` days. */
export const catchUp = (data: CalendarData, role: RoleSlug, days: number, limit: number): CalendarStory[] =>
  bestBetween(data, role, { from: addDays(data.today, -days), to: data.today }, limit);

/** The note written for this role, if there is one. */
export const noteFor = (story: CalendarStory, role: RoleSlug): string | null => story.notes[getRole(role).audiences[0]] ?? null;
