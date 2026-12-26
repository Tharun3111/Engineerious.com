import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

import { stories } from "@/db/schema";
import { authorizeAdmin } from "@/lib/auth";
import { expireNow } from "@/lib/data-cache";
import { getDb } from "@/lib/db";
import { adminUnauthorizedResponse, JSON_BODY_LIMITS, readBoundedJsonMutation } from "@/lib/request-safety";
import { STORY_CACHE_TAG } from "@/lib/story-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z
  .object({ id: z.number().int().positive().max(2_147_483_647), action: z.enum(["hide", "restore"]) })
  .strict();

/** Take an automatically published story off the site, or put it back. */
export async function POST(request: Request) {
  if (!authorizeAdmin(request)) return adminUnauthorizedResponse();

  const body = await readBoundedJsonMutation(request, JSON_BODY_LIMITS.admin);
  if (!body.ok) return body.response;
  const parsed = bodySchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Body must be { id, action }" }, { status: 400 });

  const { id, action } = parsed.data;
  const [updated] = await getDb()
    .update(stories)
    .set({ hiddenAt: action === "hide" ? new Date() : null })
    .where(eq(stories.id, id))
    .returning({ id: stories.id, slug: stories.slug });
  if (!updated) return NextResponse.json({ error: "No such story" }, { status: 404 });

  expireNow([STORY_CACHE_TAG], ["/", "/news", `/news/${updated.slug}`, "/daily", "/calendar", "/rss.xml", "/sitemap.xml"]);
  return NextResponse.json({ ok: true, id: updated.id, hidden: action === "hide" });
}
