import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/error-message";
import { authorizeCron } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { buildEdition, type EditionBuildResult } from "@/lib/edition-build";
import { explainStories, type ExplainResult } from "@/lib/explain";
import { STORY_CACHE_TAG } from "@/lib/story-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // Hobby's cap.
/** When to stop starting model calls. One can take two minutes: a timeout, then a retry. */
const EXPLAIN_MS = 160_000;

/** Explains the top stories, then picks today's edition. Runs after the news cron. */
export async function GET(request: Request) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.reason }, { status: 401 });

  const errors: string[] = [];
  const attempt = async <T,>(step: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (error) {
      const message = errorMessage(error);
      console.error(`[cron/edition] ${step} failed:`, message);
      errors.push(`${step}: ${message}`);
      return null;
    }
  };

  const explained = await attempt<ExplainResult>("explain", () => explainStories(getDb(), { deadline: Date.now() + EXPLAIN_MS }));
  // Without explanations the edition still lists the day's headlines.
  const edition = await attempt<EditionBuildResult>("edition", () => buildEdition(getDb()));
  // Also after a failure: whatever was saved before it should show.
  revalidateTag(STORY_CACHE_TAG, "max");

  const status = errors.length > 0 ? 500 : explained?.status === "failed" ? 502 : 200;
  return NextResponse.json({ explained, edition, errors }, { status });
}
