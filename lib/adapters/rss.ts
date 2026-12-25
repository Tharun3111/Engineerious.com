import Parser from "rss-parser";

import type { FeedSource } from "@/lib/sources";
import { SOURCE_TIMEOUT_MS, type IngestAdapter, type RawItem } from "@/lib/adapters/types";

const parser = new Parser();

/**
 * Downloads with fetch, not parser.parseURL: DeepMind always sends a gzipped body,
 * which rss-parser's own downloader hands to the XML parser still compressed.
 */
async function loadFeed(url: string) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "Engineerious/1.0 (+https://engineerious.com)",
      accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Status code ${response.status}`);
  return parser.parseString(await response.text());
}

/**
 * Some feeds serve their whole archive — OpenAI's is over 1,100 entries and Hugging
 * Face's over 800. Re-upserting those every hour is pure waste, and anything older
 * than the newest few dozen has a score of effectively zero anyway. Take the newest
 * slice and move on.
 */
const MAX_ITEMS_PER_FEED = 60;

/** Kept privately so explanations have something to work from. Pages show only `summary`. */
const FEED_TEXT_CHARS = 1_500;

/** Tags that sit inside a sentence, so taking them out must not leave a gap before the comma. */
const INLINE_TAG = /<\/?(?:a|abbr|b|cite|code|em|i|mark|small|span|strong|sub|sup|u)\b[^>]*>/gi;

/** Strip HTML and collapse whitespace — feed descriptions are full of markup. */
function toPlainText(html: string | undefined, max = 320): string | null {
  if (!html) return null;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(INLINE_TAG, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Usually text, but Google's feed nests it: `<author><name>…</name></author>`. */
function authorName(value: unknown): string | null {
  const name = value && typeof value === "object" ? (value as { name?: unknown[] }).name?.[0] : value;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

export function createRssAdapter(source: FeedSource): IngestAdapter {
  return {
    slug: source.slug,
    name: source.name,
    type: source.type,
    enabled: () => source.enabled !== false,
    async fetch(): Promise<RawItem[]> {
      const feed = await loadFeed(source.url);
      return feed.items
        // Markup inside a title makes the parser return an object.
        .filter((entry) => Boolean(entry.link) && typeof entry.title === "string" && entry.title.trim() !== "")
        // Do not trust feed ordering — sort by date before truncating.
        .sort(
          (a, b) =>
            (parseDate(b.isoDate ?? b.pubDate)?.getTime() ?? 0) -
            (parseDate(a.isoDate ?? a.pubDate)?.getTime() ?? 0),
        )
        .slice(0, MAX_ITEMS_PER_FEED)
        .map((entry) => ({
          type: source.type,
          title: entry.title!.trim(),
          url: entry.link!,
          summary: toPlainText(entry.contentSnippet ?? entry.content ?? entry.summary),
          source: source.name,
          sourceSlug: source.slug,
          sourceWeight: source.weight,
          author: authorName(entry.creator ?? entry.author),
          points: 0,
          publishedAt: parseDate(entry.isoDate ?? entry.pubDate),
          raw: {
            guid: entry.guid,
            categories: entry.categories,
            feedText: toPlainText((entry as { "content:encoded"?: string })["content:encoded"] ?? entry.content ?? entry.summary, FEED_TEXT_CHARS),
          },
        }));
    },
  };
}

export function createRssAdapters(sources: FeedSource[]): IngestAdapter[] {
  return sources.map(createRssAdapter);
}
