import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/error-message";
import { newsAdapters } from "@/lib/adapters";
import { authorizeCron } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ingestHttpStatus, runIngest, summarise } from "@/lib/ingest";
import { FEED_CACHE_TAG } from "@/lib/queries";
import { buildStories, type StoryBuildResult } from "@/lib/story-build";
import { STORY_CACHE_TAG } from "@/lib/story-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Hourly on Vercel Pro; daily on Hobby (see vercel.json and README). */
export async function GET(request: Request) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.reason }, { status: 401 });

  const results = await runIngest(newsAdapters());
  revalidateTag(FEED_CACHE_TAG, "max");

  // Group whatever arrived, even when some feeds failed.
  let stories: StoryBuildResult | null = null;
  let storyError: string | null = null;
  try {
    stories = await buildStories(getDb());
  } catch (error) {
    storyError = errorMessage(error);
    console.error("[cron/news] grouping failed:", storyError);
  }
  // Also after a failure: grouping saves in batches, so some stories may have changed.
  revalidateTag(STORY_CACHE_TAG, "max");

  return NextResponse.json(
    { feed: "news", ...summarise(results), stories, storyError },
    { status: storyError ? 500 : ingestHttpStatus(results) },
  );
}
