import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/error-message";
import { ossAdapters } from "@/lib/adapters";
import { authorizeCron } from "@/lib/auth";
import { expireNow } from "@/lib/data-cache";
import { getDb } from "@/lib/db";
import { ingestHttpStatus, runIngest, summarise } from "@/lib/ingest";
import { FEED_CACHE_TAG } from "@/lib/queries";
import { REPO_CACHE_TAG } from "@/lib/repo-queries";
import { syncRepos } from "@/lib/repo-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Daily. Without a token GitHub allows ten searches a minute; this run makes nine. */
export async function GET(request: Request) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.reason }, { status: 401 });

  const [results, projects] = await Promise.all([
    runIngest(ossAdapters()),
    syncRepos(getDb()).catch((error: unknown) => {
      console.error("[repo-sync]", error);
      return { error: errorMessage(error) };
    }),
  ]);
  expireNow([FEED_CACHE_TAG, REPO_CACHE_TAG], ["/sitemap.xml"]);
  return NextResponse.json(
    { feed: "oss", ...summarise(results), projects },
    { status: "error" in projects ? 502 : ingestHttpStatus(results) },
  );
}
