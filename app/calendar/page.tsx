import type { Metadata } from "next";

import { CalendarPage } from "@/components/CalendarPage";
import { fromFirstStory, recentWeeks } from "@/lib/calendar";
import { getCalendar } from "@/lib/calendar-queries";
import { SHARE_IMAGE } from "@/lib/site";
import { isoDate } from "@/lib/time";

export const revalidate = 300;

const title = "AI news calendar";
const description = "The AI story every engineer, tech lead and manager should know, for each day of the last five weeks. Add it to your own calendar.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/calendar" },
  openGraph: { title, description, url: "/calendar", images: SHARE_IMAGE },
};

export default async function Page() {
  const today = isoDate(new Date());
  const { calendar, error } = await getCalendar(recentWeeks(today), today);
  return <CalendarPage calendar={fromFirstStory(calendar)} error={error} month={null} />;
}
