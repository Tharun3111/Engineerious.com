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
    summary.kind === "automatic"
      ? { badge: "Automatic edition", kicker: `AI news, ${date}`, title: summary.headlines[0], foot: "Every story links to its sources" }
      : summary.kind === "reviewed"
        ? { badge: "Human approved", kicker: `Reviewed Daily Brief, ${date}`, title: summary.title, foot: "Every source linked, with the editor’s take" }
        : { badge: "AI-generated", kicker: `Daily Brief, ${date}`, title: summary.title, foot: "Every story links to its sources" },
  );
}
