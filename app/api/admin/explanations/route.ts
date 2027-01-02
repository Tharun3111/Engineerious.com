import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

import { storyExplanations, storyReports } from "@/db/schema";
import { authorizeAdmin } from "@/lib/auth";
import { DAILY_BRIEF_CACHE_TAG } from "@/lib/daily-queries";
import { expireNow } from "@/lib/data-cache";
import { getDb } from "@/lib/db";
import { setExplanationsEnabled } from "@/lib/explain";
import { adminUnauthorizedResponse, JSON_BODY_LIMITS, readBoundedJsonMutation } from "@/lib/request-safety";
import { PAPER_CACHE_TAG } from "@/lib/paper-queries";
import { STORY_CACHE_TAG } from "@/lib/story-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const id = z.number().int().positive().max(2_147_483_647);
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["hide", "restore"]), storyId: id }).strict(),
  z.object({ action: z.literal("switch"), enabled: z.boolean() }).strict(),
  z.object({ action: z.literal("resolve"), reportId: id }).strict(),
]);

const missing = (what: string) => NextResponse.json({ error: `No such ${what}` }, { status: 404 });

/** Take AI text off one story, or off the whole site including papers and AI-written briefs, or close a reader's report. */
export async function POST(request: Request) {
  if (!authorizeAdmin(request)) return adminUnauthorizedResponse();

  const body = await readBoundedJsonMutation(request, JSON_BODY_LIMITS.admin);
  if (!body.ok) return body.response;
  const parsed = bodySchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Unknown action or missing details" }, { status: 400 });
  const change = parsed.data;

  if (change.action === "resolve") {
    const [report] = await getDb()
      .update(storyReports)
      .set({ resolvedAt: new Date() })
      .where(and(eq(storyReports.id, change.reportId), isNull(storyReports.resolvedAt)))
      .returning({ id: storyReports.id });
    return report ? NextResponse.json({ ok: true }) : missing("open report");
  }

  if (change.action === "switch") {
    await setExplanationsEnabled(getDb(), change.enabled);
  } else {
    const [row] = await getDb()
      .update(storyExplanations)
      .set({ hiddenAt: change.action === "hide" ? new Date() : null })
      .where(eq(storyExplanations.storyId, change.storyId))
      .returning({ id: storyExplanations.storyId });
    if (!row) return missing("explanation");
  }
  // Every page that shows an explanation reads it through this tag.
  expireNow([STORY_CACHE_TAG, PAPER_CACHE_TAG, DAILY_BRIEF_CACHE_TAG], ["/", "/daily", "/calendar", "/sitemap.xml", "/rss.xml"]);
  return NextResponse.json({ ok: true });
}
