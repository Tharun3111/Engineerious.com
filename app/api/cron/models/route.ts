import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/error-message";
import { modelAdapters } from "@/lib/adapters";
import { authorizeCron } from "@/lib/auth";
import { expireNow } from "@/lib/data-cache";
import { getDb } from "@/lib/db";
import { ingestHttpStatus, runIngest, summarise } from "@/lib/ingest";
import { MODEL_CACHE_TAG } from "@/lib/model-queries";
import { syncModels } from "@/lib/model-sync";
import { FEED_CACHE_TAG } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Daily. Refreshes the /models catalogue, and the Hugging Face items the editors review. */
export async function GET(request: Request) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.reason }, { status: 401 });

  const [results, catalogue] = await Promise.all([
    runIngest(modelAdapters()),
    syncModels(getDb()).catch((error: unknown) => {
      console.error("[model-sync]", error);
      return { error: errorMessage(error) };
    }),
  ]);
  expireNow([FEED_CACHE_TAG, MODEL_CACHE_TAG], ["/sitemap.xml"]);
  return NextResponse.json(
    { feed: "models", ...summarise(results), catalogue },
    { status: "error" in catalogue ? 502 : ingestHttpStatus(results) },
  );
}
