import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type { ModelChange, ModelRatings, ModelSpec, RatingPoint } from "@/lib/models";

/**
 * Engineerious data model.
 *
 * Three aggregated feeds (news | model | oss) all live in one `items` table so the
 * home page can rank them together with a single query. Blog posts live in MDX on
 * disk; `posts` is a thin mirror used only for repurposing/distribution bookkeeping.
 */

/**
 * A structured description of a process or comparison, never raw mermaid syntax —
 * see lib/write.ts's writeOutputSchema (the actual source of truth this mirrors)
 * and components/Diagram.tsx (converts this to mermaid at render time).
 */
export type DiagramSpec = {
  type: "sequence" | "comparison";
  title: string;
  steps: { label: string; detail: string }[];
};

export const itemTypeEnum = pgEnum("item_type", ["news", "model", "oss"]);
export const itemStatusEnum = pgEnum("item_status", ["pending", "approved", "rejected"]);
export const repurposeStatusEnum = pgEnum("repurpose_status", [
  "pending_review",
  "approved",
  "scheduled",
  "published",
  "rejected",
  "failed",
]);
export const platformEnum = pgEnum("platform", [
  "linkedin",
  "x",
  "instagram",
  "youtube",
  "facebook",
]);
export const submissionStatusEnum = pgEnum("submission_status", [
  "pending",
  "accepted",
  "rejected",
]);
export const digestStatusEnum = pgEnum("digest_status", [
  "generating",
  "writing",
  "pending_review",
  "approved",
  "published",
  "rejected",
  "failed",
]);
export const newsletterStatusEnum = pgEnum("newsletter_status", [
  "draft",
  "approved",
  "sending",
  "queued",
  "sent",
  "failed",
  "canceled",
]);

/**
 * One row per ingestion source. `weight` seeds authority into the ranking formula so
 * items rank sensibly before any human votes exist (see lib/ranking.ts).
 */
export const sources = pgTable(
  "sources",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    type: itemTypeEnum("type").notNull(),
    adapter: text("adapter").notNull(),
    url: text("url"),
    weight: doublePrecision("weight").notNull().default(1),
    enabled: boolean("enabled").notNull().default(true),
    lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sources_slug_key").on(t.slug)],
);

/**
 * One event, covered by one or more items. Built automatically by lib/story-build.ts.
 * `slug` is a public permalink: set once, never changed, even when the title is.
 * Rank is computed at read time from `rankWeight`, so it cannot go stale.
 */
export const stories = pgTable(
  "stories",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    topics: jsonb("topics").$type<string[]>().notNull().default([]),
    publisherCount: integer("publisher_count").notNull(),
    rankWeight: doublePrecision("rank_weight").notNull(),
    firstPublishedAt: timestamp("first_published_at", { withTimezone: true }).notNull(),
    lastPublishedAt: timestamp("last_published_at", { withTimezone: true }).notNull(),
    /** Set by an admin to take a story off the site. The builder never clears it. */
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("stories_slug_key").on(t.slug),
    index("stories_first_published_idx").on(t.firstPublishedAt),
    index("stories_last_published_idx").on(t.lastPublishedAt),
  ],
);

export const items = pgTable(
  "items",
  {
    id: serial("id").primaryKey(),
    type: itemTypeEnum("type").notNull(),
    status: itemStatusEnum("status").notNull().default("approved"),
    title: text("title").notNull(),
    url: text("url").notNull(),
    /** sha256 of the canonicalised URL — the dedupe key across overlapping feeds. */
    urlHash: text("url_hash").notNull(),
    summary: text("summary"),
    /** One-line "why it matters". Always rendered with an AI-generated label. */
    aiNote: text("ai_note"),
    source: text("source").notNull(),
    sourceSlug: text("source_slug").notNull(),
    sourceWeight: doublePrecision("source_weight").notNull().default(1),
    author: text("author"),
    points: integer("points").notNull().default(0),
    score: doublePrecision("score").notNull().default(0),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    rankedAt: timestamp("ranked_at", { withTimezone: true }),
    rawJson: jsonb("raw_json"),
    /**
     * Human-reviewed, immutable public copy. Ingestion may continue to update the
     * live row, but /ai and topic pages render this snapshot exclusively.
     */
    curatedSnapshot: jsonb("curated_snapshot"),
    curatedAt: timestamp("curated_at", { withTimezone: true }),
    curatedBy: text("curated_by"),
    /** The story this item covers. Null until grouped, or when it is not AI news. */
    storyId: integer("story_id").references(() => stories.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("items_url_hash_key").on(t.urlHash),
    index("items_type_score_idx").on(t.type, t.score),
    index("items_score_idx").on(t.score),
    index("items_published_idx").on(t.publishedAt),
    index("items_status_idx").on(t.status),
    // Snapshot type is the immutable publication field. Status + live score
    // supports the public filter/order even if ingestion later reclassifies row.type.
    index("items_curated_visibility_idx").on(t.status, t.score),
    index("items_story_idx").on(t.storyId),
  ],
);

/**
 * Two roles in one table. For human-written posts, this is a mirror of MDX
 * frontmatter (written on demand — see lib/content/blog.ts syncPost) so repurpose
 * jobs and distribution links have a stable FK; the MDX file on disk stays the
 * source of truth for the body, and `body` here stays null.
 *
 * For daily-pipeline auto-generated posts, `body` is non-null and IS the source of
 * truth — Vercel's production filesystem is read-only, so a serverless cron route
 * cannot write a new content/blog/*.mdx file at runtime, and committing to git from
 * a cron job was rejected as unnecessary complexity/fragility for what a database
 * row does natively. lib/content/blog.ts's getPost()/getAllPosts() check both
 * sources and merge them.
 *
 * `format`/`origin`/`sourceStatus`/`testedStatus`/`authenticityStatus` mirror the
 * exact frontmatter contract in lib/content/frontmatter.ts (plain text, not pgEnum,
 * matching how `pillar` above is already stored — validate at the app layer with
 * that same Zod schema, not a DB constraint).
 */
export const posts = pgTable(
  "posts",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    dek: text("dek"),
    pillar: text("pillar").notNull(),
    canonical: text("canonical"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** { linkedin: "https://...", x: "https://..." } — filled in after publishing. */
    distribution: jsonb("distribution").$type<Record<string, string>>().default({}),

    /** Null for MDX-mirrored posts. Non-null + source of truth for DB-native posts. */
    body: text("body"),
    draft: boolean("draft").notNull().default(true),
    format: text("format"),
    origin: text("origin"),
    sourceStatus: text("source_status"),
    testedStatus: text("tested_status"),
    authenticityStatus: text("authenticity_status"),
    tags: jsonb("tags").$type<string[]>().default([]),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),

    /**
     * DB-native (pipeline) posts only — never populated for MDX-mirrored posts. See
     * lib/write.ts's writeOutputSchema.
     */
    tldr: text("tldr"),
    keyFacts: jsonb("key_facts").$type<string[]>(),
    /** Ticker symbols topically relevant to the post — see lib/stocks.ts's StockStrip join. */
    relevantTickers: jsonb("relevant_tickers").$type<string[]>(),
    /**
     * Structured spec only, never raw mermaid text — see components/Diagram.tsx, which
     * converts this to mermaid syntax at render time.
     */
    diagram: jsonb("diagram").$type<DiagramSpec>(),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("posts_slug_key").on(t.slug)],
);

export const repurposeJobs = pgTable(
  "repurpose_jobs",
  {
    id: serial("id").primaryKey(),
    postSlug: text("post_slug").notNull(),
    platform: platformEnum("platform").notNull(),
    status: repurposeStatusEnum("status").notNull().default("pending_review"),
    /** Platform-native draft body, generated by lib/repurpose. Human edits allowed. */
    draft: text("draft").notNull(),
    /** Carousel outlines, hooks, alt text — anything not part of the main body. */
    meta: jsonb("meta"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    publishedUrl: text("published_url"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("repurpose_jobs_post_platform_key").on(t.postSlug, t.platform),
    index("repurpose_jobs_status_idx").on(t.status),
  ],
);

export const submissions = pgTable(
  "submissions",
  {
    id: serial("id").primaryKey(),
    type: itemTypeEnum("type").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    note: text("note"),
    submitterEmail: text("submitter_email"),
    status: submissionStatusEnum("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("submissions_status_idx").on(t.status)],
);

/**
 * One row per calendar day — the "day" as a first-class object for the daily
 * research→write→review pipeline. `date` is a DATE column (no time component) so
 * "today's digest" is a simple unique lookup regardless of what hour the cron ran.
 */
export const digests = pgTable(
  "digests",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    status: digestStatusEnum("status").notNull().default("generating"),
    blogPostSlug: text("blog_post_slug"),
    /** Server-rendered outbox artifact. Newsletter prepare/save regenerates it from dailyPublished. */
    emailHtml: text("email_html"),
    /**
     * Newsletter delivery is a separate, human-approved outbox. Web publication
     * never changes this state, and existing digests remain null until prepared.
     */
    newsletterStatus: newsletterStatusEnum("newsletter_status"),
    newsletterSubject: text("newsletter_subject"),
    newsletterVersion: integer("newsletter_version").notNull().default(0),
    /** SHA-256 of the exact subject + deterministic emailHtml approved for send. */
    newsletterApprovedHash: text("newsletter_approved_hash"),
    newsletterApprovedAt: timestamp("newsletter_approved_at", { withTimezone: true }),
    newsletterApprovedBy: text("newsletter_approved_by"),
    /** Persisted before the separate provider send call; the external idempotency boundary. */
    newsletterBroadcastId: text("newsletter_broadcast_id"),
    newsletterClaimedAt: timestamp("newsletter_claimed_at", { withTimezone: true }),
    newsletterError: text("newsletter_error"),
    stockSummary: jsonb("stock_summary"),
    /** Stage 4 output — structured flags the human reviews before approving. */
    reviewReport: jsonb("review_report"),
    /**
     * Private, mutable Daily Brief working copy. The writer and admin editor may
     * replace this value while the digest is under review; public routes never
     * read it. Validation lives in lib/daily-brief.ts so malformed JSON fails
     * closed instead of becoming public content.
     */
    dailyDraft: jsonb("daily_draft"),
    /**
     * Immutable public snapshot captured atomically when a reviewed Daily Brief
     * is published. Public routes read this column exclusively.
     */
    dailyPublished: jsonb("daily_published"),
    /** Optimistic concurrency token for edits to dailyDraft. */
    draftVersion: integer("draft_version").notNull().default(0),
    /** SHA-256 of the reviewed payload with myTake excluded. */
    reviewedContentHash: text("reviewed_content_hash"),
    /** SHA-256 of the exact human-confirmed myTake text. */
    myTakeConfirmedHash: text("my_take_confirmed_hash"),
    myTakeConfirmedAt: timestamp("my_take_confirmed_at", { withTimezone: true }),
    myTakeConfirmedBy: text("my_take_confirmed_by"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("digests_date_key").on(t.date),
    uniqueIndex("digests_newsletter_broadcast_id_key").on(t.newsletterBroadcastId),
    index("digests_status_idx").on(t.status),
    index("digests_status_date_idx").on(t.status, t.date),
    index("digests_newsletter_status_date_idx").on(t.newsletterStatus, t.date),
  ],
);

/**
 * Audit trail for the gather+research stages (Stages 1-2). Kept even for days that
 * don't produce a publishable digest, so "did we already look at this topic" and
 * "how many Tavily credits did today cost" are answerable without re-running anything.
 */
export const researchRuns = pgTable(
  "research_runs",
  {
    id: serial("id").primaryKey(),
    /**
     * Unique, not just indexed — this is the actual concurrency guard. The daily
     * cron route inserts with `onConflictDoNothing({ target: digestId })`; the
     * constraint (not app-level logic) is what makes "did research already happen
     * for this digest" atomic under a true concurrent double-invocation.
     */
    digestId: integer("digest_id")
      .notNull()
      .references(() => digests.id),
    date: date("date").notNull(),
    /** Raw Stage 1 output — RSS/API items + Tavily search results, pre-synthesis. */
    gatheredItems: jsonb("gathered_items"),
    /** Stage 2 (Sonnet) structured findings array — ranked candidates with source URLs. */
    findings: jsonb("findings"),
    /** Sonnet's own coverage-gap notes, surfaced to the human reviewer, not hidden. */
    coverageNotes: text("coverage_notes"),
    tavilyCreditsUsed: integer("tavily_credits_used").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("research_runs_digest_id_key").on(t.digestId),
    index("research_runs_date_idx").on(t.date),
  ],
);

/**
 * Daily close + % change per tracked ticker, both providers' raw responses kept for
 * the cross-check audit trail. `flagged` is set when Finnhub and Twelve Data disagree
 * beyond tolerance, or |% change| is implausibly large — either holds the day for
 * manual review rather than publishing a possibly-wrong number under a byline.
 */
export const stockQuotes = pgTable(
  "stock_quotes",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    ticker: text("ticker").notNull(),
    finnhubData: jsonb("finnhub_data"),
    twelvedataData: jsonb("twelvedata_data"),
    percentChange: doublePrecision("percent_change"),
    flagged: boolean("flagged").notNull().default(false),
    flagReason: text("flag_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("stock_quotes_date_ticker_key").on(t.date, t.ticker),
    index("stock_quotes_flagged_idx").on(t.flagged),
  ],
);

/**
 * Durable signup and synchronization ledger. Postgres captures every request before
 * provider work, while the Resend segment remains authoritative for delivery-time
 * unsubscribe state. `resendContactId` null means an active row still needs syncing.
 */
export const subscribers = pgTable(
  "subscribers",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    resendContactId: text("resend_contact_id"),
    resendSyncAttemptedAt: timestamp("resend_sync_attempted_at", { withTimezone: true }),
    resendSyncError: text("resend_sync_error"),
    subscribedAt: timestamp("subscribed_at", { withTimezone: true }).notNull().defaultNow(),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("subscribers_email_key").on(t.email),
    check("subscribers_email_canonical_check", sql`${t.email} = lower(btrim(${t.email}))`),
  ],
);

/**
 * Privacy-preserving fixed-window counters for unauthenticated mutation routes.
 * `identityHash` is always an HMAC-SHA256 digest produced by
 * lib/public-rate-limit.ts; raw client addresses and email addresses must never
 * enter this table. The composite key identifies a fixed window; migration 0010's
 * database function locks every requested key in deterministic order and updates
 * all dimensions together or none.
 */
export const publicMutationRateLimits = pgTable(
  "public_mutation_rate_limits",
  {
    scope: text("scope").notNull(),
    identityHash: text("identity_hash").notNull(),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
    requestCount: integer("request_count").notNull(),
    requestLimit: integer("request_limit").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({
      name: "public_mutation_rate_limits_pkey",
      columns: [t.scope, t.identityHash, t.windowStartedAt],
    }),
    index("public_mutation_rate_limits_expires_idx").on(t.expiresAt),
    check(
      "public_mutation_rate_limits_scope_check",
      sql`${t.scope} in ('subscribe_client', 'subscribe_email', 'submit_client')`,
    ),
    check(
      "public_mutation_rate_limits_identity_hash_check",
      sql`char_length(${t.identityHash}) = 64 and ${t.identityHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "public_mutation_rate_limits_count_check",
      sql`${t.requestCount} >= 1 and ${t.requestLimit} >= 1 and ${t.requestCount} <= ${t.requestLimit}`,
    ),
    check(
      "public_mutation_rate_limits_window_check",
      sql`${t.expiresAt} > ${t.windowStartedAt}`,
    ),
  ],
);

/** What the model wrote about one story, after every check in lib/explain-rules.ts passed. */
export type StoryExplanationContent = {
  whatHappened: string;
  whyItMatters: string;
  engineers: string;
  leaders: string;
  everyone: string;
  tryThis: string | null;
  /** Items the text relies on. If one is later rejected, the text stops showing. */
  sourceIds: number[];
};

/**
 * AI-written explanations. They publish without review, so they are always labelled.
 * `content` is null when no draft passed the checks: the story then shows its headline only.
 */
export const storyExplanations = pgTable("story_explanations", {
  storyId: integer("story_id").primaryKey().references(() => stories.id, { onDelete: "cascade" }),
  content: jsonb("content").$type<StoryExplanationContent>(),
  /** Hash of the reports last sent to the model, so new coverage triggers a rewrite. */
  inputHash: text("input_hash").notNull(),
  model: text("model").notNull(),
  attempts: integer("attempts").notNull().default(1),
  error: text("error"),
  /** Set by an admin. A rewrite never clears it. */
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Money spent on explanations per UTC day, in millionths of a dollar. Reserved before each call. */
export const aiSpend = pgTable("ai_spend", {
  day: date("day").primaryKey(),
  microUsd: bigint("micro_usd", { mode: "number" }).notNull(),
});

/** The automatic daily edition: which stories, in order. Their text is read live, so hiding one works here too. */
export const dailyEditions = pgTable("daily_editions", {
  date: date("date").primaryKey(),
  storyIds: jsonb("story_ids").$type<number[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** "Report a problem" from readers. No personal details are asked for or kept. */
export const storyReports = pgTable(
  "story_reports",
  {
    id: serial("id").primaryKey(),
    /** Exactly one of these two is set. */
    storyId: integer("story_id").references(() => stories.id, { onDelete: "cascade" }),
    paperId: text("paper_id").references(() => papers.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [
    index("story_reports_open_idx").on(t.createdAt).where(sql`${t.resolvedAt} is null`),
    check("story_reports_one_subject", sql`num_nonnulls(${t.storyId}, ${t.paperId}) = 1`),
  ],
);

/** A research paper in plain words. Written by AI from the abstract alone. */
export type PaperSummary = {
  inShort: string;
  problem: string;
  approach: string;
  found: string;
  meaning: string;
  caution: string | null;
  terms: { term: string; meaning: string }[];
};

/** Papers people are voting for on Hugging Face, with arXiv's own (CC0) details. See lib/paper-sync.ts. */
export const papers = pgTable(
  "papers",
  {
    /** The arXiv id, such as "2612.39766". Also the page address. */
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    abstract: text("abstract").notNull(),
    authors: jsonb("authors").$type<string[]>().notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    /** The day it was listed for voting. */
    listedOn: date("listed_on").notNull(),
    votes: integer("votes").notNull(),
    repoUrl: text("repo_url"),
    summary: jsonb("summary").$type<PaperSummary>(),
    summaryModel: text("summary_model"),
    summarisedAt: timestamp("summarised_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    /** Set by an admin. A sync never clears it. */
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("papers_listed_idx").on(t.listedOn)],
);

export type StarPoint = { date: string; stars: number };

/** Open-source projects that pass the published rules in lib/repos.ts. */
export const repos = pgTable("repos", {
  /** GitHub's own id, which survives a rename. */
  id: bigint("id", { mode: "number" }).primaryKey(),
  name: text("name").notNull(),
  url: text("url").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  language: text("language"),
  license: text("license").notNull(),
  stars: integer("stars").notNull(),
  /** One point a day, oldest first. */
  starHistory: jsonb("star_history").$type<StarPoint[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  pushedAt: timestamp("pushed_at", { withTimezone: true }).notNull(),
  /** The last sync it passed the rules in. */
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
});

/** Switches an admin can flip without a deploy. */
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  enabled: boolean("enabled").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * AI models people can choose between, refreshed daily by lib/model-sync.ts. History sits
 * on the row, so a refresh is one statement and a change can never be saved without it.
 */
export const models = pgTable("models", {
  /** Public permalink. Never renamed. */
  slug: text("slug").primaryKey(),
  lab: text("lab").notNull(),
  spec: jsonb("spec").$type<ModelSpec>().notNull(),
  ratings: jsonb("ratings").$type<ModelRatings>().notNull().default({}),
  ratedOn: date("rated_on"),
  /** Newest first. */
  changes: jsonb("changes").$type<ModelChange[]>().notNull().default([]),
  ratingHistory: jsonb("rating_history").$type<RatingPoint[]>().notNull().default([]),
  /** When the source last listed it. A short gap is a fault there, not a retirement. */
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ModelRow = typeof models.$inferSelect;
export type Story = typeof stories.$inferSelect;
export type NewStory = typeof stories.$inferInsert;
export type Item = typeof items.$inferSelect;
export type NewItem = typeof items.$inferInsert;
export type Source = typeof sources.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type RepurposeJob = typeof repurposeJobs.$inferSelect;
export type Submission = typeof submissions.$inferSelect;
export type Digest = typeof digests.$inferSelect;
export type ResearchRun = typeof researchRuns.$inferSelect;
export type StockQuote = typeof stockQuotes.$inferSelect;
export type Subscriber = typeof subscribers.$inferSelect;
export type PublicMutationRateLimit = typeof publicMutationRateLimits.$inferSelect;
export type ItemType = (typeof itemTypeEnum.enumValues)[number];
export type Platform = (typeof platformEnum.enumValues)[number];
export type DigestStatus = (typeof digestStatusEnum.enumValues)[number];
export type NewsletterStatus = (typeof newsletterStatusEnum.enumValues)[number];
