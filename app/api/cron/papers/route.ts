import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/error-message";
import { authorizeCron } from "@/lib/auth";
import { expireNow } from "@/lib/data-cache";
import { getDb } from "@/lib/db";
import type { ExplainResult } from "@/lib/explain";
import { runIngest, summarise } from "@/lib/ingest";
import { summarisePapers } from "@/lib/paper-explain";
import { PAPER_CACHE_TAG } from "@/lib/paper-queries";
import { fetchPapers, paperNews } from "@/lib/paper-source";
import { savePapers } from "@/lib/paper-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // Hobby's cap.
/** When to stop starting model calls. One can take two minutes: a timeout, then a retry. */
const SUMMARISE_MS = 120_000;

/** Daily, before the news run, which turns the most popular papers into stories. */
export async function GET(request: Request) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.reason }, { status: 401 });

  const now = new Date();
  const errors: string[] = [];
  const attempt = async <T,>(step: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (error) {
      const message = errorMessage(error);
      console.error(`[cron/papers] ${step} failed:`, message);
      errors.push(`${step}: ${message}`);
      return null;
    }
  };

  const found = await attempt("fetch", () => fetchPapers(now));
  const saved = found && (await attempt("save", () => savePapers(getDb(), found)));
  const news =
    found &&
    summarise(await runIngest([{ slug: "hf-papers", name: "Popular papers", type: "news", enabled: () => true, fetch: async () => paperNews(found, now) }]));
  // Papers saved on an earlier day may still be waiting for a summary.
  const summaries = await attempt<ExplainResult>("summarise", () => summarisePapers(getDb(), { now, deadline: Date.now() + SUMMARISE_MS }));
  expireNow([PAPER_CACHE_TAG], ["/sitemap.xml"]);

  // Either is missing only when its step threw, and then `errors` has already decided.
  const failed = errors.length > 0 || news!.failed > 0 || summaries!.status === "failed";
  return NextResponse.json({ saved, news, summaries, errors }, { status: failed ? 502 : 200 });
}
