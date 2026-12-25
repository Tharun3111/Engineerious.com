import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

import { papers, stories, storyReports } from "@/db/schema";
import { getDb } from "@/lib/db";
import { REPORT_REASONS, type ReportReason } from "@/lib/explanations";
import { PAPER_ID } from "@/lib/papers";
import { enforcePublicMutationRateLimit } from "@/lib/public-rate-limit";
import { JSON_BODY_LIMITS, readBoundedJsonMutation } from "@/lib/request-safety";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    storyId: z.number().int().positive().max(2_147_483_647).optional(),
    paperId: z.string().regex(PAPER_ID).optional(),
    reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
    note: z.string().trim().max(500).optional().default(""),
    // Visually hidden from people. A filled value is acknowledged but never stored.
    company: z.string().max(200).optional().default(""),
  })
  .strict()
  .refine(({ storyId, paperId }) => (storyId === undefined) !== (paperId === undefined));

const reply = (body: { ok: boolean; error?: string }, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { "cache-control": "private, no-store", ...headers } });
const unavailable = () => reply({ ok: false, error: "Reports are not working right now." }, 503);

/** A reader says something is wrong with a story or a paper summary. It goes to the admin page; nothing changes by itself. */
export async function POST(request: Request) {
  const body = await readBoundedJsonMutation(request, JSON_BODY_LIMITS.publicSubmit);
  if (!body.ok) return body.response;
  const parsed = bodySchema.safeParse(body.value);
  if (!parsed.success) return reply({ ok: false, error: "Choose what is wrong, and keep the note under 500 characters." }, 400);
  const { storyId, paperId, reason, note, company } = parsed.data;
  if (company.trim()) return reply({ ok: true });

  try {
    // Shares the hourly allowance with link submissions.
    const limit = await enforcePublicMutationRateLimit({ action: "submit", request });
    if (limit.status === "limited") {
      return reply({ ok: false, error: "You have sent several reports. Try again later." }, 429, { "retry-after": String(limit.retryAfterSeconds) });
    }
    if (limit.status === "unavailable") {
      console.error("[report] rate limit unavailable");
      return unavailable();
    }
    const [subject] =
      storyId === undefined
        ? await getDb().select({ id: papers.id }).from(papers).where(and(eq(papers.id, paperId!), isNull(papers.hiddenAt)))
        : await getDb().select({ id: stories.id }).from(stories).where(and(eq(stories.id, storyId), isNull(stories.hiddenAt)));
    if (!subject) return reply({ ok: false, error: "This page is no longer on the site." }, 404);
    await getDb().insert(storyReports).values({ storyId, paperId, reason, note: note || null });
    return reply({ ok: true });
  } catch (error) {
    console.error("[report]", error);
    return unavailable();
  }
}
