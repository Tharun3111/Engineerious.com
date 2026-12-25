import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

import { papers, repos } from "@/db/schema";
import { authorizeAdmin } from "@/lib/auth";
import { expireNow } from "@/lib/data-cache";
import { getDb } from "@/lib/db";
import { PAPER_CACHE_TAG } from "@/lib/paper-queries";
import { PAPER_ID, paperIdFromUrl } from "@/lib/papers";
import { REPO_CACHE_TAG } from "@/lib/repo-queries";
import { adminUnauthorizedResponse, JSON_BODY_LIMITS, readBoundedJsonMutation } from "@/lib/request-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ action: z.enum(["hide", "restore"]), target: z.string().trim().min(3).max(300) }).strict();

/** Accepts what an editor has to hand: a page address here, an arXiv or GitHub link, or a bare id or name. */
export function readTarget(target: string): { paperId: string } | { repoName: string } | null {
  const paperId = paperIdFromUrl(target) ?? target.replace(/^.*\/papers\//, "");
  if (PAPER_ID.test(paperId)) return { paperId };
  const repoName = /^(?:https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+?)\/?$/.exec(target)?.[1];
  return repoName ? { repoName } : null;
}

/** Take an automatically listed paper or project off the site, or put it back. */
export async function POST(request: Request) {
  if (!authorizeAdmin(request)) return adminUnauthorizedResponse();

  const body = await readBoundedJsonMutation(request, JSON_BODY_LIMITS.admin);
  if (!body.ok) return body.response;
  const parsed = bodySchema.safeParse(body.value);
  const target = parsed.success ? readTarget(parsed.data.target) : null;
  if (!parsed.success || !target) return NextResponse.json({ error: "Enter an arXiv number, a paper link, or a GitHub project" }, { status: 400 });

  const hiddenAt = parsed.data.action === "hide" ? new Date() : null;
  const [updated] =
    "paperId" in target
      ? await getDb().update(papers).set({ hiddenAt }).where(eq(papers.id, target.paperId)).returning({ title: papers.title })
      : await getDb().update(repos).set({ hiddenAt }).where(eq(sql`lower(${repos.name})`, target.repoName.toLowerCase())).returning({ title: repos.name });
  if (!updated) return NextResponse.json({ error: "That is not listed on the site" }, { status: 404 });

  expireNow(["paperId" in target ? PAPER_CACHE_TAG : REPO_CACHE_TAG], ["/sitemap.xml"]);
  return NextResponse.json({ ok: true, title: updated.title, hidden: hiddenAt !== null });
}
