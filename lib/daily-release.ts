import { inArray } from "drizzle-orm";
import { z } from "zod";

import { items } from "@/db/schema";
import type { SourceTexts } from "@/lib/daily-auto";
import { expireNow } from "@/lib/data-cache";
import { DAILY_BRIEF_CACHE_TAG } from "@/lib/daily-queries";
import type { Database } from "@/lib/db";
import { env } from "@/lib/env";
import { submitUrls } from "@/lib/indexnow";
import { isTrustedPage } from "@/lib/publishers";

/** Refreshes every page that shows a day's brief. */
export function refreshDaily(date: string): void {
  expireNow([DAILY_BRIEF_CACHE_TAG], ["/", "/daily", `/daily/${date}`, "/sitemap.xml", "/rss.xml"]);
}

export async function announceDaily(date: string): Promise<void> {
  refreshDaily(date);
  const site = env.siteUrl.replace(/\/$/, "");
  await submitUrls([`${site}/daily/${date}`, `${site}/daily`, `${site}/`]);
}

const gatheredSchema = z.object({
  tavily: z.array(z.object({ results: z.array(z.object({ url: z.string(), title: z.string(), content: z.string(), rawContent: z.string().nullish() })) })),
  recentItemIds: z.array(z.number().int()),
});

/** The text behind each trusted address the research was given. Empty when the stored evidence cannot be read. */
export async function loadSourceTexts(db: Database, gathered: unknown): Promise<SourceTexts> {
  const texts = new Map<string, string[]>();
  const parsed = gatheredSchema.safeParse(gathered);
  if (!parsed.success) return texts;
  const add = (url: string, found: (string | null | undefined)[]) => {
    if (!isTrustedPage(url)) return;
    texts.set(url, [...(texts.get(url) ?? []), ...found.filter((text) => text != null)]);
  };
  const { tavily, recentItemIds } = parsed.data;
  for (const { results } of tavily) for (const page of results) add(page.url, [page.title, page.content, page.rawContent]);
  if (recentItemIds.length > 0) {
    const rows = await db.select({ url: items.url, title: items.title, summary: items.summary }).from(items).where(inArray(items.id, recentItemIds));
    for (const row of rows) add(row.url, [row.title, row.summary]);
  }
  return texts;
}
