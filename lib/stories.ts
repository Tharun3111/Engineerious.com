import type { Item, Story } from "@/db/schema";
import { hostname } from "@/lib/dedupe";
import { isHttpUrl, isPrimarySourceUrl } from "@/lib/editorial-safety";
import { paperIdFromUrl } from "@/lib/papers";
import { storyWeight } from "@/lib/ranking";
import { cleanHeadline } from "@/lib/story-cluster";
import { classifyTopics } from "@/lib/story-topics";

const EXCERPT_CHARS = 220;
const SLUG_CHARS = 70;
/** Matches lib/sources.ts's "4-5 = primary lab / first-party release" band. */
const PRIMARY_SOURCE_WEIGHT = 4;

export type StoryItem = Pick<
  Item,
  "id" | "title" | "url" | "urlHash" | "summary" | "source" | "sourceSlug" | "sourceWeight" | "points" | "publishedAt" | "firstSeen" | "rawJson"
>;

/** What a report's time means: Hacker News gives only the time a link was shared there. */
export type TimeBasis = "published" | "shared" | "found";

/** One outlet's report, in the shape pages render. Dates are ISO so the cache keeps them intact. */
export type CoverageView = {
  id: number;
  title: string;
  url: string;
  publisher: string;
  isPrimary: boolean;
  /** When it was published, or the closest we know: see `timeBasis`. */
  publishedAt: string;
  timeBasis: TimeBasis;
  discussion: string | null;
};

export type StoryView = {
  id: number;
  slug: string;
  title: string;
  /** Short quote from `lead`'s own feed, never a full article. */
  excerpt: string | null;
  topics: string[];
  publisherCount: number;
  firstPublishedAt: string;
  lastPublishedAt: string;
  lead: CoverageView;
  /** Every report including the lead, oldest first. */
  coverage: CoverageView[];
};

/** A publish date later than the moment we fetched it is a feed error. */
export function itemTime(item: Pick<StoryItem, "publishedAt" | "firstSeen">): Date {
  return item.publishedAt && item.publishedAt <= item.firstSeen ? item.publishedAt : item.firstSeen;
}

function timeBasis(item: StoryItem): TimeBasis {
  if (item.sourceSlug === "hn-algolia") return "shared";
  return item.publishedAt && item.publishedAt <= item.firstSeen ? "published" : "found";
}

/** Links found on Hacker News arrive with a domain instead of a name. */
const PUBLISHER_NAMES: Record<string, string> = {
  "anthropic.com": "Anthropic", "apnews.com": "AP News", "arxiv.org": "arXiv", "bbc.com": "BBC", "bloomberg.com": "Bloomberg",
  "cnbc.com": "CNBC", "ft.com": "Financial Times", "github.com": "GitHub", "huggingface.co": "Hugging Face",
  "nvidia.com": "NVIDIA", "npr.org": "NPR", "nytimes.com": "The New York Times", "openai.com": "OpenAI", "reuters.com": "Reuters", "the-decoder.com": "The Decoder",
  "theguardian.com": "The Guardian", "theinformation.com": "The Information", "washingtonpost.com": "The Washington Post",
  "wsj.com": "The Wall Street Journal", "x.com": "X",
};

/** Each subdomain here belongs to a different author. */
const SHARED_HOSTS =
  /(?:^|\.)(?:github\.io|substack\.com|medium\.com|wordpress\.com|blogspot\.com|tumblr\.com|ghost\.io|beehiiv\.com|vercel\.app|netlify\.app|pages\.dev|web\.app|hf\.space|notion\.site|readthedocs\.io)$/;
const SAME_PUBLISHER: Record<string, string> = { "twitter.com": "x.com", "bbc.co.uk": "bbc.com" };

/** One company is one voice, however many of its own subdomains and blogs carry the post. */
export function publisherKey(item: Pick<StoryItem, "url">): string {
  const host = hostname(item.url);
  if (/(?:^|\.)(?:google|google\.com|googleblog\.com)$/.test(host)) return "google";
  if (SHARED_HOSTS.test(host)) return host;
  const labels = host.split(".");
  // "bbc.co.uk" needs three labels; "openai.com" needs two.
  const keep = /\.(?:com?|org|net|ac|gov|edu)\.[a-z]{2}$/.test(host) ? 3 : 2;
  const domain = labels.slice(-keep).join(".");
  return SAME_PUBLISHER[domain] ?? domain;
}

function publisherName(item: StoryItem): string {
  if (item.sourceSlug === "hn-algolia") return PUBLISHER_NAMES[publisherKey(item)] ?? item.source;
  // "The Verge AI" is the feed; "The Verge" is the publisher.
  return item.sourceSlug.endsWith("-ai") ? item.source.replace(/ AI$/, "") : item.source;
}

export function byTime(a: StoryItem, b: StoryItem): number {
  return itemTime(a).getTime() - itemTime(b).getTime() || a.id - b.id;
}

/** A lab's own post counts as first-party however we found it. */
function isPrimary(item: StoryItem): boolean {
  return item.sourceWeight >= PRIMARY_SOURCE_WEIGHT || isPrimarySourceUrl(item.url);
}

/** The original source; then the most authoritative report; then the most discussed; then the earliest. */
export function pickLead(members: readonly StoryItem[]): StoryItem {
  return [...members].sort(
    (a, b) =>
      Number(isPrimary(b)) - Number(isPrimary(a)) || b.sourceWeight - a.sourceWeight || b.points - a.points || byTime(a, b),
  )[0];
}

export function storySlug(title: string, urlHash: string): string {
  const words = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const short = words.length > SLUG_CHARS ? words.slice(0, SLUG_CHARS).replace(/-[^-]*$/, "") : words;
  return `${short || "story"}-${urlHash.slice(0, 8)}`;
}

export type StoryFacts = Pick<
  Story,
  "title" | "topics" | "publisherCount" | "rankWeight" | "firstPublishedAt" | "lastPublishedAt"
>;

/** A paper is research whatever its title says. */
function topicsOf(members: readonly StoryItem[]): string[] {
  const topics = classifyTopics(members.map((member) => member.title));
  const isPaper = members.some((member) => paperIdFromUrl(member.url) !== null);
  return isPaper && !topics.includes("research") ? ["research", ...topics.slice(0, 2)] : topics;
}

/** Everything stored on a story row, derived only from its (non-empty) members. */
export function describeStory(members: readonly StoryItem[]): StoryFacts {
  const ordered = [...members].sort(byTime);
  const publisherCount = new Set(members.map(publisherKey)).size;
  return {
    title: cleanHeadline(pickLead(members).title),
    topics: topicsOf(members),
    publisherCount,
    rankWeight: storyWeight({
      sourceWeight: Math.max(...members.map((member) => member.sourceWeight)),
      publishers: publisherCount,
      points: Math.max(...members.map((member) => member.points)),
    }),
    firstPublishedAt: itemTime(ordered[0]),
    lastPublishedAt: itemTime(ordered[ordered.length - 1]),
  };
}

export function excerptOf(summary: string | null): string | null {
  const text = (summary ?? "")
    .replace(/\s*The post .{1,200} appeared first on .{1,80}$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  if (text.length <= EXCERPT_CHARS) return text;
  return `${text.slice(0, EXCERPT_CHARS).replace(/\s+\S*$/, "").replace(/[\s,;:.–—-]+$/, "")}…`;
}

function toCoverage(item: StoryItem): CoverageView {
  const discussion = (item.rawJson as { discussion?: unknown } | null)?.discussion;
  return {
    id: item.id,
    title: cleanHeadline(item.title),
    url: item.url,
    publisher: publisherName(item),
    isPrimary: isPrimary(item),
    publishedAt: itemTime(item).toISOString(),
    timeBasis: timeBasis(item),
    discussion: typeof discussion === "string" && isHttpUrl(discussion) ? discussion : null,
  };
}

/** Null when moderation has left the story with nothing to show. */
export function toStoryView(story: Pick<Story, "id" | "slug" | "topics">, items: readonly StoryItem[]): StoryView | null {
  const members = items.filter((item) => isHttpUrl(item.url)).sort(byTime);
  if (members.length === 0) return null;
  const facts = describeStory(members);
  const lead = pickLead(members);
  return {
    id: story.id,
    slug: story.slug,
    title: facts.title,
    // A submitted link's summary is the submitter's own note, not the publisher's words.
    excerpt: lead.sourceSlug === "submission" ? null : excerptOf(lead.summary),
    topics: story.topics,
    publisherCount: facts.publisherCount,
    firstPublishedAt: facts.firstPublishedAt.toISOString(),
    lastPublishedAt: facts.lastPublishedAt.toISOString(),
    lead: toCoverage(lead),
    coverage: members.map(toCoverage),
  };
}
