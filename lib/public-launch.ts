/**
 * Two tiers, because they answer different questions.
 *
 * CLOSED: not ready, and not re-openable by flipping an env var. /resources is a set of
 * placeholder cards, not a reader-ready library. A launch flag must never make
 * placeholder claims indexable. /news and /models were closed while they showed raw
 * feeds, and reopened as grouped stories and as the lib/model-sync.ts catalogue. /open-source
 * reopened the same way, as projects picked by the rules in lib/repos.ts.
 *
 * DEFERRED: implemented surfaces waiting on a launch decision, gated on
 * PUBLIC_RESEARCH_ENABLED. A deferred route opens only for the exact value "true".
 */
export const CLOSED_PUBLIC_PREFIXES = ["/resources"] as const;

export const DEFERRED_PUBLIC_PREFIXES = [
  "/open-source",
  "/submit",
  "/pillars",
] as const;

export type PublicItemType = "news" | "model" | "oss";

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function isClosedPublicPath(pathname: string): boolean {
  return matchesPrefix(pathname, CLOSED_PUBLIC_PREFIXES);
}

export function isDeferredPublicPath(pathname: string): boolean {
  // The list itself is public; only the old per-item pages under it wait.
  if (pathname === "/open-source" || pathname === "/open-source/") return false;
  return matchesPrefix(pathname, DEFERRED_PUBLIC_PREFIXES);
}

export function shouldCloseResearchPath(pathname: string, enabledValue?: string): boolean {
  if (isClosedPublicPath(pathname)) return true;
  return enabledValue !== "true" && isDeferredPublicPath(pathname);
}

/**
 * Dynamic Server Components can stream a visual not-found boundary after an HTTP
 * 200 status has already been committed. Reject malformed Daily date URLs in the
 * request proxy so the transport status and the rendered page cannot disagree.
 * Valid dates still reach the page, where the published-snapshot query decides
 * whether that issue exists.
 */
export function isInvalidDailyDatePath(pathname: string): boolean {
  if (pathname === "/daily" || pathname === "/daily/") return false;
  if (!pathname.startsWith("/daily/")) return false;

  const match = /^\/daily\/(\d{4}-\d{2}-\d{2})(?:\/|\/opengraph-image)?$/.exec(pathname);
  if (!match) return true;

  const value = match[1];
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value;
}

/** Story permalinks end in the 8-character id from lib/stories.ts. Anything else is a
 * guess or a retired numeric item URL, and must get a real 404 status. */
export function isInvalidStoryPath(pathname: string): boolean {
  if (pathname === "/news/" || !pathname.startsWith("/news/")) return false;
  return !/^\/news\/[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}\/?$/.test(pathname);
}

/** Model pages have named addresses. A bare number is a retired item URL. */
export function isInvalidModelPath(pathname: string): boolean {
  if (pathname === "/models/" || !pathname.startsWith("/models/")) return false;
  return !/^\/models\/(?!\d+\/?$)[a-z0-9]+(?:[.-]+[a-z0-9]+)*\/?$/.test(pathname);
}

/** Paper pages are addressed by arXiv number. */
export function isInvalidPaperPath(pathname: string): boolean {
  if (pathname === "/papers/" || !pathname.startsWith("/papers/")) return false;
  return !/^\/papers\/\d{4}\.\d{4,5}\/?$/.test(pathname);
}

/**
 * The topic registry is finite and author-controlled. Reject unknown or nested
 * slugs at the request boundary so they receive a literal 404 even though the
 * app-wide loading boundary streams dynamic pages. Known-but-inactive topics
 * still reach the page, where current public content determines visibility.
 */
export function isInvalidTopicPath(pathname: string): boolean {
  if (pathname === "/topics" || pathname === "/topics/") return false;
  if (!pathname.startsWith("/topics/")) return false;

  const match = /^\/topics\/([^/]+)\/?$/.exec(pathname);
  return !match || !TOPIC_SLUGS.some((slug) => slug === match[1]);
}

/**
 * Public item visibility must be enforced where rows are read, not only where a
 * route is rendered. That keeps archive, search, sitemap-derived dates, and any
 * future feed consumer from leaking a type whose dedicated route is closed.
 *
 * For the current launch contract only reviewed open-source items have a public
 * feed surface, and only while the research gate is explicitly enabled.
 */
export function isPublicItemType(type: PublicItemType, enabledValue?: string): boolean {
  return type === "oss" && enabledValue === "true";
}
import { TOPIC_SLUGS } from "@/lib/topics";
