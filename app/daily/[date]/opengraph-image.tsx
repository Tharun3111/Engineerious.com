import { notFound } from "next/navigation";

import { dailyDateSchema } from "@/lib/daily-brief";
import { describeIssue, getIssue } from "@/lib/daily-issues";
import { SHARE_CARD_SIZE, shareCard } from "@/lib/share-card";

export const runtime = "nodejs";
export const alt = "Engineerious Daily: AI news for one day";
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!dailyDateSchema.safeParse(date).success) notFound();

  const { issue, error } = await getIssue(date);
  if (!issue && error) throw new Error("The requested Daily image could not be generated safely.");
  if (!issue) notFound();

  const summary = describeIssue(issue);
  return shareCard(
    summary.kind === "reviewed"
      ? { badge: "HUMAN APPROVED", kicker: `REVIEWED DAILY BRIEF / ${date}`, title: summary.title, foot: "Source-linked · Reviewed snapshot · Editor’s take" }
      : { badge: "AUTOMATIC EDITION", kicker: `AI NEWS / ${date}`, title: summary.headlines[0], foot: "Every story links to its sources" },
  );
}
