import { addDays, bestBetween, noteFor, storiesOn, type CalendarData, type CalendarStory } from "@/lib/calendar";
import type { IcsEvent } from "@/lib/ics";
import { getRole, ROLES, type RoleSlug } from "@/lib/roles";
import { longDate } from "@/lib/time";

export const RHYTHMS = [
  { slug: "daily", label: "Every day", about: "One all-day note each morning with the day before's top stories." },
  { slug: "weekly", label: "Fridays only", about: "One all-day note each Friday with the week's five biggest stories." },
] as const;
export type Rhythm = (typeof RHYTHMS)[number]["slug"];

/** The file a calendar app fetches, such as "engineer-daily.ics". */
export const calendarFile = (role: RoleSlug, rhythm: Rhythm) => `${role}-${rhythm}.ics`;
export const CALENDAR_FEEDS = ROLES.flatMap((role) => RHYTHMS.map((rhythm) => ({ file: calendarFile(role.slug, rhythm.slug), role, rhythm: rhythm.slug })));

/** Links that open each calendar app with the feed filled in. */
export function calendarLinks(site: string, role: RoleSlug, rhythm: Rhythm) {
  const url = `${site}/calendar/feeds/${calendarFile(role, rhythm)}`;
  const webcal = url.replace(/^https?:/, "webcal:");
  return {
    url,
    apps: [
      { name: "Google Calendar", href: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` },
      { name: "Apple Calendar", href: webcal },
      { name: "Outlook", href: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=${encodeURIComponent("Engineerious AI news")}` },
    ],
  };
}

const WEEKLY_STORIES = 5;
const FRIDAY = 5;

function describe(site: string, role: RoleSlug, intro: string, stories: readonly CalendarStory[]): string {
  const list = stories.map((story, index) => {
    const note = noteFor(story, role);
    return [`${index + 1}. ${story.title}`, note && `${note} (AI-generated)`, `${site}/news/${story.slug}`].filter(Boolean).join("\n");
  });
  return [intro, ...list, `See the whole calendar: ${site}/calendar`].join("\n\n");
}

/**
 * A day's entry covers the day before. That day is over, so the entry is complete
 * whenever the calendar app happens to fetch it.
 */
export function calendarEvents(site: string, calendar: CalendarData, role: RoleSlug, rhythm: Rhythm): IcsEvent[] {
  const { readers } = getRole(role);
  return calendar.days.flatMap(({ date }): IcsEvent[] => {
    if (date > calendar.today) return [];
    const before = addDays(date, -1);
    const weekly = rhythm === "weekly";
    const from = addDays(date, -7);
    // A week that began before this calendar does would lose stories as the calendar moves on.
    if (weekly && (new Date(date).getUTCDay() !== FRIDAY || from < calendar.days[0].date)) return [];
    const stories = weekly ? bestBetween(calendar, role, { from, to: before }, WEEKLY_STORIES) : storiesOn(calendar, before, role);
    if (stories.length === 0) return [];
    return [{
      uid: `${date}-${role}-${rhythm}@engineerious.com`,
      date,
      summary: `${weekly ? "The week in AI" : "AI news"}: ${stories[0].title}`,
      description: describe(site, role, weekly ? `The week's biggest AI stories for ${readers}.` : `The AI stories ${readers} should know from ${longDate(before)}.`, stories),
      url: weekly ? `${site}/calendar` : `${site}/calendar#${before}`,
    }];
  });
}
