# Database Schema

PostgreSQL, through Drizzle ORM. `db/schema.ts` is the source of truth; if this file disagrees with it,
this file is wrong. The tables below were read on 2026-12-29 from a local PostgreSQL 16 database built by
applying all 15 migrations. The production database was not inspected.

## Tables

There is no `users` table: readers have no accounts, and the one admin signs in with a password held in
the environment. A role, followed topics and saved stories stay in the reader's browser.

A column can be empty unless its notes say "required".

### items

One row per link collected from a source: news, models and open source together, so they can be ranked together.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| type | item_type | required |
| status | item_status | required, default `'approved'` |
| title | text | required |
| url | text | required |
| url_hash | text | required, unique, SHA-256 of the cleaned-up address; stops duplicates |
| summary | text |  |
| ai_note | text | shown with an AI label |
| source | text | required |
| source_slug | text | required |
| source_weight | double precision | required, default `1` |
| author | text |  |
| points | integer | required, default `0` |
| score | double precision | required, default `0`, see `lib/ranking.ts` |
| first_seen | timestamptz | required, default `now()`, never overwritten |
| published_at | timestamptz |  |
| ranked_at | timestamptz |  |
| raw_json | jsonb |  |
| curated_snapshot | jsonb | reviewed public copy, never edited in place |
| curated_at | timestamptz |  |
| curated_by | text |  |
| story_id | integer | points to `stories.id` |

### stories

One event, covered by one or more items. Built by `lib/story-build.ts`.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| slug | text | required, unique, public address, never changed |
| title | text | required |
| topics | jsonb | required, default `'[]'` |
| publisher_count | integer | required |
| rank_weight | double precision | required |
| first_published_at | timestamptz | required |
| last_published_at | timestamptz | required |
| hidden_at | timestamptz | set by an admin; the builder never clears it |
| created_at | timestamptz | required, default `now()` |

### story_explanations

AI-written notes on a story. Published without review and always labelled.

| Column | Type | Notes |
|---|---|---|
| story_id | integer | primary key, points to `stories.id` |
| content | jsonb | empty when no draft passed the checks |
| input_hash | text | required, changes when new reports arrive |
| model | text | required |
| attempts | integer | required, default `1` |
| error | text |  |
| hidden_at | timestamptz | set by an admin; a rewrite never clears it |
| updated_at | timestamptz | required, default `now()` |

### story_reports

"Report a problem" from readers. Holds no personal details unless a reader types them in the note.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| story_id | integer | points to `stories.id` |
| reason | text | required |
| note | text |  |
| created_at | timestamptz | required, default `now()` |
| resolved_at | timestamptz | empty while the report is open |
| paper_id | text | points to `papers.id` |

### daily_editions

The automatic edition for a date: which stories, in order. Their text is read live.

| Column | Type | Notes |
|---|---|---|
| date | date | primary key |
| story_ids | jsonb | required |
| created_at | timestamptz | required, default `now()` |

### papers

Papers listed on Hugging Face, with details from arXiv.

| Column | Type | Notes |
|---|---|---|
| id | text | primary key, arXiv number, also the page address |
| title | text | required |
| abstract | text | required |
| authors | jsonb | required |
| published_at | timestamptz | required |
| listed_on | date | required, day it was listed for voting |
| votes | integer | required |
| repo_url | text |  |
| summary | jsonb | written by AI from the abstract |
| summary_model | text |  |
| summarised_at | timestamptz |  |
| attempts | integer | required, default `0` |
| error | text |  |
| hidden_at | timestamptz | set by an admin; a sync never clears it |
| first_seen | timestamptz | required, default `now()` |

### repos

Open-source projects that pass the rules in `lib/repos.ts`.

| Column | Type | Notes |
|---|---|---|
| id | bigint | primary key, GitHub's own id |
| name | text | required |
| url | text | required |
| description | text | required |
| category | text | required |
| language | text |  |
| license | text | required |
| stars | integer | required |
| star_history | jsonb | required, one point a day, oldest first |
| created_at | timestamptz | required |
| pushed_at | timestamptz | required |
| seen_at | timestamptz | required, last sync in which it passed the rules |
| hidden_at | timestamptz |  |

### models

The AI model catalogue, with its price, limit and rating history on the row.

| Column | Type | Notes |
|---|---|---|
| slug | text | primary key, public address, never renamed |
| lab | text | required |
| spec | jsonb | required |
| ratings | jsonb | required, default `'{}'` |
| rated_on | date |  |
| changes | jsonb | required, default `'[]'`, newest first |
| rating_history | jsonb | required, default `'[]'` |
| last_seen | timestamptz | required, when the source last listed it |
| created_at | timestamptz | required, default `now()` |

### digests

One row per day for the Daily Brief: private draft, published copy and newsletter state. A published row with no `reviewed_by` was written by AI and not checked by a person.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| date | date | required, unique |
| status | digest_status | required, default `'generating'` |
| blog_post_slug | text |  |
| email_html | text |  |
| stock_summary | jsonb |  |
| review_report | jsonb |  |
| reviewed_by | text |  |
| reviewed_at | timestamptz |  |
| published_at | timestamptz |  |
| email_sent_at | timestamptz |  |
| error | text |  |
| created_at | timestamptz | required, default `now()` |
| updated_at | timestamptz | required, default `now()` |
| daily_draft | jsonb | private working copy |
| daily_published | jsonb | the public copy, saved once |
| draft_version | integer | required, default `0`, stops two edits overwriting each other |
| reviewed_content_hash | text |  |
| my_take_confirmed_hash | text |  |
| my_take_confirmed_at | timestamptz |  |
| my_take_confirmed_by | text |  |
| newsletter_status | newsletter_status |  |
| newsletter_subject | text |  |
| newsletter_version | integer | required, default `0` |
| newsletter_approved_hash | text |  |
| newsletter_approved_at | timestamptz |  |
| newsletter_approved_by | text |  |
| newsletter_broadcast_id | text | unique, stops a second send |
| newsletter_claimed_at | timestamptz |  |
| newsletter_error | text |  |

### research_runs

What the daily research job collected and found, kept as a record.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| digest_id | integer | required, unique, points to `digests.id` |
| date | date | required |
| gathered_items | jsonb |  |
| findings | jsonb |  |
| tavily_credits_used | integer | required, default `0` |
| created_at | timestamptz | required, default `now()` |
| coverage_notes | text |  |

### stock_quotes

Daily price change per ticker from two providers, for cross-checking.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| date | date | required |
| ticker | text | required |
| finnhub_data | jsonb |  |
| twelvedata_data | jsonb |  |
| percent_change | double precision |  |
| flagged | boolean | required, default `false` |
| flag_reason | text |  |
| created_at | timestamptz | required, default `now()` |

### posts

Articles. For MDX files this is only a mirror; the file is the source of truth.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| slug | text | required, unique |
| title | text | required |
| dek | text |  |
| pillar | text | required |
| canonical | text |  |
| published_at | timestamptz |  |
| distribution | jsonb | default `'{}'` |
| created_at | timestamptz | required, default `now()` |
| updated_at | timestamptz | required, default `now()` |
| body | text | empty for posts that live in MDX files |
| draft | boolean | required, default `true` |
| format | text |  |
| origin | text |  |
| source_status | text |  |
| tested_status | text |  |
| authenticity_status | text |  |
| tags | jsonb | default `'[]'` |
| reviewed_by | text |  |
| reviewed_at | timestamptz |  |
| tldr | text |  |
| key_facts | jsonb |  |
| relevant_tickers | jsonb |  |
| diagram | jsonb |  |

### repurpose_jobs

Drafts of social posts made from an article. A person posts them by hand.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| post_slug | text | required |
| platform | platform | required |
| status | repurpose_status | required, default `'pending_review'` |
| draft | text | required |
| meta | jsonb |  |
| scheduled_for | timestamptz |  |
| published_url | text |  |
| error | text |  |
| created_at | timestamptz | required, default `now()` |
| updated_at | timestamptz | required, default `now()` |

### submissions

Links suggested through `/submit`.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| type | item_type | required |
| title | text | required |
| url | text | required |
| note | text |  |
| submitter_email | text |  |
| status | submission_status | required, default `'pending'` |
| created_at | timestamptz | required, default `now()` |

### subscribers

Newsletter signups, saved before the email provider is contacted.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| email | text | required, unique |
| resend_contact_id | text | empty until the provider has the address |
| subscribed_at | timestamptz | required, default `now()` |
| unsubscribed_at | timestamptz |  |
| resend_sync_attempted_at | timestamptz |  |
| resend_sync_error | text |  |

### public_mutation_rate_limits

Counters that limit the public forms. Holds keyed hashes, never addresses.

| Column | Type | Notes |
|---|---|---|
| scope | text | part of the primary key |
| identity_hash | text | part of the primary key, HMAC-SHA256 |
| window_started_at | timestamptz | part of the primary key |
| request_count | integer | required |
| request_limit | integer | required |
| expires_at | timestamptz | required |
| updated_at | timestamptz | required, default `now()` |

### sources

One row per source the site reads, with its last run and last error.

| Column | Type | Notes |
|---|---|---|
| id | integer | primary key, counts up |
| slug | text | required, unique |
| name | text | required |
| type | item_type | required |
| adapter | text | required |
| url | text |  |
| weight | double precision | required, default `1` |
| enabled | boolean | required, default `true` |
| last_fetched_at | timestamptz |  |
| last_error | text |  |
| created_at | timestamptz | required, default `now()` |

### site_settings

Switches an admin can change without a deploy.

| Column | Type | Notes |
|---|---|---|
| key | text | primary key, such as `explanations` |
| enabled | boolean | required |
| updated_at | timestamptz | required, default `now()` |

### ai_spend

What AI explanations and paper summaries cost per UTC day.

| Column | Type | Notes |
|---|---|---|
| day | date | primary key |
| micro_usd | bigint | required, millionths of a dollar, reserved before each call |

### Fixed value lists

| Type | Values |
|---|---|
| digest_status | generating, writing, pending_review, approved, published, rejected, failed |
| item_status | pending, approved, rejected |
| item_type | news, model, oss |
| newsletter_status | draft, approved, sending, queued, sent, failed, canceled |
| platform | linkedin, x, instagram, youtube, facebook |
| repurpose_status | pending_review, approved, scheduled, published, rejected, failed |
| submission_status | pending, accepted, rejected |

## Relationships

- stories 1 -> many items (`items.story_id`). An item without a story is not grouped yet, or is not AI news.
- stories 1 -> 0 or 1 story_explanations (`story_id` is also its primary key)
- stories 1 -> many story_reports
- papers 1 -> many story_reports. Each report is about one story or one paper, never both.
- digests 1 -> 0 or 1 research_runs (`digest_id` is unique)

Linked by value only, with no foreign key:

- `daily_editions.story_ids` lists `stories.id`
- `story_explanations.content.sourceIds` lists `items.id`
- `repurpose_jobs.post_slug` and `digests.blog_post_slug` match `posts.slug`
- `items.source_slug` holds the slug of its source; the source may have no row in `sources`

## Constraints & indexes

- Unique:
  - `digests` (date)
  - `digests` (newsletter_broadcast_id)
  - `items` (url_hash)
  - `posts` (slug)
  - `repurpose_jobs` (post_slug, platform)
  - `research_runs` (digest_id)
  - `sources` (slug)
  - `stock_quotes` (date, ticker)
  - `stories` (slug)
  - `subscribers` (email)
- Indexes:
  - `digests` (newsletter_status, date), (status, date), (status)
  - `items` (status, score), (published_at), (score), (status), (story_id), (type, score)
  - `papers` (listed_on)
  - `public_mutation_rate_limits` (expires_at)
  - `repurpose_jobs` (status)
  - `research_runs` (date)
  - `stock_quotes` (flagged)
  - `stories` (first_published_at), (last_published_at)
  - `story_reports` (created_at) where resolved_at is null
  - `submissions` (status)
- Foreign keys with ON DELETE behaviour:
  - `items.story_id` to `stories.id`: set null
  - `research_runs.digest_id` to `digests.id`: no action (the delete is refused)
  - `story_explanations.story_id` to `stories.id`: cascade
  - `story_reports.story_id` to `stories.id`: cascade
  - `story_reports.paper_id` to `papers.id`: cascade
- Checks:
  - `subscribers.email` must be lower case with no spaces around it
  - `story_reports` must name exactly one of a story or a paper
  - `public_mutation_rate_limits` allows three scopes, 64-character hashes, counts within the limit, and an end after its start
- Functions: `consume_public_mutation_rate_limits` checks and raises every counter for a request, or none. It exists only in the migrations, not in `db/schema.ts`.
- Triggers: none

## Rules

- There is no shared set of columns. `updated_at` exists only on `digests`, `posts`, `public_mutation_rate_limits`, `repurpose_jobs`, `site_settings`, `story_explanations`.
- Never rename or drop a column without a migration, and never in one that deploys by itself (see Migrations).
- Public addresses (`stories.slug`, `models.slug`) are permanent. `items.first_seen` is never overwritten.
- The code opens no transactions, because the production driver has no interactive ones. A change that must be all or nothing goes in one statement.
- Row-level security / access rules per table: row-level security is off on every table. Only the server connects, and access is decided in the code (see SECURITY.md).

## Migrations

- How to run:
  - After editing `db/schema.ts`: `npm run db:generate`, then commit the new files in `db/migrations`. CI fails if they are missing.
  - By hand: `npm run db:migrate` (uses `DATABASE_URL`)
  - In production: `npm run db:deploy` runs before each production build. It applies all waiting migrations in one transaction, and stops the deploy if one fails or would drop, delete, rename or change the type of something.
  - `npm run db:check` checks the migration history.
- Naming convention: `NNNN_random_words.sql`, named by drizzle-kit. Never edit or renumber one that has been applied.
