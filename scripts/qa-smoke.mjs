#!/usr/bin/env node
/**
 * Dependency-free deploy gate. Checks status codes, feed population, and the
 * presence of the newsletter form on every route that matters.
 *
 *   npm run qa:smoke                                  # localhost:3000
 *   BASE_URL=https://<preview>.vercel.app npm run qa:smoke
 *
 * This is the cheap half of QA. The expensive half — real rendering, responsive
 * breakpoints, console/network errors, visual diffs — is gstack /qa and /browse.
 * See gstack/README.md.
 */

const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** `feed: true` asserts the page rendered populated rows, not an empty/error state. */
const ROUTES = [
  { path: "/", newsletter: true },
  { path: "/news", contains: "AI news", feed: true },
  { path: "/calendar", contains: "The AI news you should not miss", feed: true },
  { path: "/calendar/2026-12", contains: "AI news in December 2026" },
  { path: "/calendar/2026-13", expect: 404 },
  { path: "/calendar/feeds/engineer-daily.ics", contains: "BEGIN:VCALENDAR" },
  { path: "/calendar/feeds/not-a-role.ics", expect: 404 },
  { path: "/models", contains: "Which AI model should you use?", feed: true },
  { path: "/models/compare", contains: "Compare models" },
  { path: "/models/cost", contains: "What will an AI model cost you?", feed: true },
  { path: "/papers", contains: "AI papers people are voting for", feed: true },
  { path: "/papers/1", expect: 404 },
  { path: "/open-source", contains: "How projects are picked", feed: true },
  // Retired numeric item URLs and guesses; real permalinks end in an 8-character id.
  { path: "/for/engineer", contains: "AI news for engineers", feed: true },
  { path: "/for/not-a-role", expect: 404 },
  { path: "/you", contains: "only in this browser" },
  { path: "/api/reader-feed", contains: '"entries"' },
  { path: "/news/1", expect: 404 },
  { path: "/models/1", expect: 404 },
  // Well-formed addresses of things that do not exist: a real 404, not a 200 page.
  { path: "/news/not-a-story-01234567", expect: 404 },
  { path: "/models/not-a-model", expect: 404 },
  { path: "/papers/2612.99999", expect: 404 },
  // Placeholder library: unlike the deferred routes below, this stays shut even
  // when PUBLIC_RESEARCH_ENABLED=true.
  { path: "/resources", expect: 404 },
  { path: "/blog" },
  { path: "/daily", contains: "Daily" },
  { path: "/daily/not-a-date", expect: 404 },
  { path: "/ai", contains: "Reviewed signal" },
  { path: "/topics/not-a-topic", expect: 404 },
  { path: "/api/search", contains: '"kind":"project"' },
  { path: "/archive" },
  // Gated by PUBLIC_RESEARCH_ENABLED (proxy.ts + lib/public-launch.ts). This
  // list assumes the deployment under test has the same state as QA_GATE_CLOSED.
  ...(process.env.QA_GATE_CLOSED === "true"
    ? [
        { path: "/open-source/1", expect: 404 },
        { path: "/pillars/eval-first", expect: 404 },
        { path: "/submit", expect: 404 },
        { path: "/api/submit", method: "POST", body: {}, expect: 404 },
      ]
    : [
        { path: "/pillars/eval-first" },
        { path: "/submit", contains: "Suggest a link for review" },
        // Invalid input proves the endpoint is reachable without writing a row.
        { path: "/api/submit", method: "POST", body: {}, expect: 400 },
      ]),
  { path: "/about", newsletter: true },
  { path: "/privacy", contains: "Privacy, in plain language." },
  { path: "/subscribe", newsletter: true },
  { path: "/rss.xml", contains: "<rss" },
  { path: "/rss/news.xml", contains: "<rss" },
  { path: "/rss/papers.xml", contains: "<rss" },
  { path: "/rss/engineer.xml", contains: "<rss" },
  { path: "/rss/not-a-feed.xml", expect: 404 },
  {
    path: "/sitemap.xml",
    contains: "<urlset",
    // Exact pages: a headline may put "models" in a story address.
    excludes: /<loc>https?:\/\/[^/<]+\/(?:news\/1|models\/compare|resources|submit)[/<]/,
  },
  { path: "/robots.txt", contains: "Sitemap:" },
  { path: "/admin", expectOneOf: [401, 503] },
  { path: "/api/admin/digests", method: "POST", body: {}, expectOneOf: [401, 503] },
  { path: "/api/admin/curated-ai", method: "POST", body: {}, expectOneOf: [401, 503] },
  { path: "/api/admin/stories", method: "POST", body: {}, expectOneOf: [401, 503] },
  { path: "/api/admin/listings", method: "POST", body: {}, expectOneOf: [401, 503] },
  { path: "/api/admin/explanations", method: "POST", body: {}, expectOneOf: [401, 503] },
  { path: "/api/report", method: "POST", body: {}, expect: 400 },
  { path: "/api/admin/newsletters", method: "POST", body: {}, expectOneOf: [401, 503] },
  { path: "/api/admin/subscribers", method: "POST", body: {}, expectOneOf: [401, 503] },
  { path: "/api/cron/papers", expect: 401 },
  { path: "/api/cron/news", expect: 401 },
  { path: "/api/cron/models", expect: 401 },
  { path: "/api/cron/oss", expect: 401 },
  { path: "/api/cron/rank", expect: 401 },
  { path: "/api/cron/daily-digest", expect: 401 },
  { path: "/api/cron/daily-write", expect: 401 },
  { path: "/api/cron/edition", expect: 401 },
];

const failures = [];
const warnings = [];

for (const route of ROUTES) {
  const url = `${baseUrl}${route.path}`;
  const expectedStatuses = route.expectOneOf ?? [route.expect ?? 200];

  let res;
  let html = "";
  const started = Date.now();

  try {
    res = await fetch(url, {
      redirect: "manual",
      method: route.method ?? "GET",
      headers: route.body === undefined ? undefined : { "content-type": "application/json" },
      body: route.body === undefined ? undefined : JSON.stringify(route.body),
    });
    html = await res.text();
  } catch (error) {
    failures.push(`${route.path} — request failed: ${error.message}`);
    continue;
  }

  const ms = Date.now() - started;

  if (!expectedStatuses.includes(res.status)) {
    failures.push(
      `${route.path} — expected ${expectedStatuses.join(" or ")}, got ${res.status}`,
    );
    continue;
  }
  if (res.status !== 200) {
    console.log(`✓ ${route.path} → ${res.status} (${ms}ms)`);
    continue;
  }

  if (route.contains && !html.includes(route.contains)) {
    failures.push(`${route.path} — missing expected content: ${route.contains}`);
    continue;
  }

  if (route.excludes) {
    const leaked = html.match(route.excludes)?.[0];
    if (leaked) {
      failures.push(`${route.path} — unexpectedly contains closed path: ${leaked}`);
      continue;
    }
  }

  if (route.feed) {
    if (html.includes('data-feed-state="error"')) {
      failures.push(`${route.path} — feed rendered an ERROR state (check DATABASE_URL)`);
      continue;
    }
    if (html.includes('data-feed-state="empty"')) {
      // Not fatal on a fresh install: the cron may simply not have run yet.
      warnings.push(`${route.path} — feed is EMPTY (has the ingestion cron run?)`);
    }
  }

  if (route.newsletter && !html.includes('data-testid="newsletter-cta"')) {
    failures.push(`${route.path} — newsletter CTA is missing`);
    continue;
  }

  console.log(`✓ ${route.path} (${ms}ms)`);
}

for (const warning of warnings) console.warn(`⚠ ${warning}`);

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed:`);
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${ROUTES.length} checks passed against ${baseUrl}.`);
}
