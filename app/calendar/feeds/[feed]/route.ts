import { recentWeeks } from "@/lib/calendar";
import { CALENDAR_FEEDS, calendarEvents } from "@/lib/calendar-feeds";
import { getCalendar } from "@/lib/calendar-queries";
import { env } from "@/lib/env";
import { buildIcs } from "@/lib/ics";
import { SITE_NAME } from "@/lib/site";
import { isoDate } from "@/lib/time";

export const revalidate = 900;
/** Any other address gets a 404. */
export const dynamicParams = false;

export const generateStaticParams = () => CALENDAR_FEEDS.map(({ file }) => ({ feed: file }));

export async function GET(_request: Request, { params }: { params: Promise<{ feed: string }> }) {
  const { feed: file } = await params;
  const feed = CALENDAR_FEEDS.find((entry) => entry.file === file);
  if (!feed) return new Response("Not found.", { status: 404 });
  const today = isoDate(new Date());
  const { calendar, error } = await getCalendar(recentWeeks(today), today);
  // An empty calendar during an outage would delete every entry the reader has.
  if (error) return new Response("This calendar could not load. Try again later.", { status: 503, headers: { "retry-after": "900" } });
  const { role, rhythm } = feed;
  const body = buildIcs({
    name: `${SITE_NAME}: AI news for ${role.readers}`,
    description: role.intro,
    events: calendarEvents(env.siteUrl.replace(/\/$/, ""), calendar, role.slug, rhythm),
  });
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `inline; filename="engineerious-${file}"`,
      "cache-control": "public, max-age=0, s-maxage=900, stale-while-revalidate=3600",
    },
  });
}
