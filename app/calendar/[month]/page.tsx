import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CalendarPage, monthName } from "@/components/CalendarPage";
import { isCalendarMonth, monthRange } from "@/lib/calendar";
import { getCalendar } from "@/lib/calendar-queries";
import { SHARE_IMAGE } from "@/lib/site";
import { isoDate } from "@/lib/time";

export const revalidate = 300;

type Props = { params: Promise<{ month: string }> };

/** Built on the first visit, then kept. */
export const generateStaticParams = () => [];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { month } = await params;
  if (!isCalendarMonth(month, isoDate(new Date()))) return { title: "Page not found", robots: { index: false, follow: false } };
  const title = `AI news calendar for ${monthName(month)}`;
  const description = `The AI story every engineer, tech lead and manager should know, for each day of ${monthName(month)}.`;
  const url = `/calendar/${month}`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, images: SHARE_IMAGE } };
}

export default async function Page({ params }: Props) {
  const { month } = await params;
  const today = isoDate(new Date());
  if (!isCalendarMonth(month, today)) notFound();
  return <CalendarPage {...await getCalendar(monthRange(month), today)} month={month} />;
}
