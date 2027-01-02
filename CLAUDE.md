# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Engineerious: a Next.js 16 (App Router) site that ranks AI news/model/open-source items with the
Hacker News formula and publishes engineering writing, backed by Postgres
(Neon in prod, node-postgres locally) via Drizzle, deployed on Vercel. The UI is calm and neutral:
white cards on a pale page, one indigo accent for actions, a dark sticky header, Instrument Sans, and a
full dark theme. `app/globals.css` holds the tokens; `tests/palette.test.ts` holds every pair to WCAG AA.

**Design rules** (`tests/design-rules.test.ts` holds the first two): public text uses only 14, 16, 18,
21, 24, 30, 36, 48, 60 and 72px; links and buttons carry no arrows, and facts are joined with commas,
not middle dots. Indigo means something you can act on; a topic's colour (`data-topic`) appears only in
tags, dots and thin bars, never as the background of a card or page. No small label above a heading
unless it says something the heading does not. Lines stay near 80 characters (`max-w-[58ch]`). Motion is
120 to 240ms: hover, a day fading in when it changes, nothing on scroll. `TOPIC_COLOURS` in
`lib/share-card.tsx` repeats the topic colours for share pictures.

**Lists**: `.story-grid` sets the row pattern, so page sizes must fill it: 1 + a multiple of 6 with a
lead, a multiple of 6 without. Ranked lists are three cards, then an index (`Podium.tsx`, `.index`): the
line over each row is a bar of the number the list is sorted by, and a sentence beside the list says what
that number does not prove. Filters go in `PageHead`'s `foot`. The home page shows each story once.

**Brand rule**: shared surfaces carry the Engineerious name only. The author's name appears on
`/about` and on work they personally sign or review (`AUTHOR_NAME` / `bylineFor` in `lib/site.ts`).
The card at the foot of every page (`components/SayHello.tsx`) shows a coffee, LinkedIn and email link
once each is set in the environment. LinkedIn and email go through `/linkedin` and `/email`, since
both addresses have the name.

**Publishing decision (2026-12-24, Daily Briefs added 2027-01-01)**: AI explanations on news stories,
the automatic daily edition and the Daily Brief publish without review, always with an AI label. They
are never marked "verified" or "Human approved" and never written in the author's voice. Articles, the
editor's take, newsletter sending, social posting, and marking anything verified still need a person.

## Commands

```bash
npm run dev                    # local dev (Turbopack)
npm run typecheck              # tsc --noEmit
npm run lint
npm run build

npm test                       # vitest run (tests/*.test.ts)
npx vitest run tests/frontmatter.test.ts   # single unit test file
npm run test:coverage          # vitest with coverage — see gate below
npm run test:e2e               # playwright (e2e/*.spec.ts), starts its own dev server
npx playwright test e2e/brand-flow.spec.ts # single e2e file
BASE_URL=https://preview.vercel.app npm run test:e2e  # against a deployed URL, no local server

npm run test:e2e:seed          # fixtures for e2e; needs TEST_DATABASE_URL (local, name ends in _test)

npm run db:generate            # drizzle-kit generate — after editing db/schema.ts
npm run db:migrate             # by hand; production deploys run db:deploy themselves
npm run cron:all               # trigger every ingestion route against BASE_URL (default localhost:3000)
npm run qa:smoke               # dependency-free deploy gate; run before gstack /qa or e2e

npm run post:new -- "Title" --pillar mcp --format article   # scaffold human draft in content/blog
npm run post:check -- <slug>   # provenance + voice-guide lint; omit slug for all posts
npm run post:ship -- <slug> --by "Name"   # human-only: draft:false + verified + reviewer
```

**Coverage gate**: `vitest.config.mts` enforces **100% statements/branches/functions/lines** on the
whole codebase, scripts included. Do not add ignore comments or exclusions; if a branch cannot be
reached, remove it. Set `TEST_DATABASE_URL` (local, name ends in `_test`): without it the database
tests skip and the gate fails. `tests/race-db.ts` slips a change in just before a chosen SQL statement.

**E2E data**: seed, then build with `DATABASE_URL` set to the same database, or tests that need
articles fail.

**Browser automation**: use gstack `/browse` for all of it — do not add Puppeteer/other drivers.
QA workflow and DOM assertions the gate relies on: `gstack/README.md`.

## Architecture

### Launch gate — the site is deliberately smaller than the codebase

`proxy.ts` always closes placeholder `/resources`; it also
closes `/open-source/*` item pages, `/submit`, and `/pillars/*` unless
`PUBLIC_RESEARCH_ENABLED=true`. The `/open-source` list itself is live. Every closed response is a 404 with
`X-Robots-Tag: noindex, nofollow`. Query and sitemap boundaries mirror the route gate.
`docs/launch-runbook.md` is the source of truth for what's live vs. deferred and the pre-promote
checklist (`qa:smoke` + `test:e2e` + a 404/noindex check on the deferred paths).

### Editorial integrity is enforced in the frontmatter schema, not by convention

`lib/content/frontmatter.ts` requires every MDX post to declare `format`, `origin` (`human` |
`ai_assisted` | `ai_generated`), `sourceStatus`, `testedStatus`, and `authenticityStatus`. A
`superRefine` makes `authenticityStatus: verified` invalid without both `reviewedBy` and
`reviewedAt` — a post cannot be marked verified without a named human reviewer and a timestamp.
`docs/daily-codex-editorial-task.md` describes the scheduled agent pipeline that drafts posts
(`editorial_aggregator` finds candidates → drafts land under `content/blog` with
`draft: true, origin: ai_generated, authenticityStatus: pending` → `editorial_reviewer` checks
claims) and sourced research briefs land in `content/research/YYYY-MM-DD-topic.md` even when no
draft is written. That pipeline never sets `draft: false` or `authenticityStatus: verified` and
never commits/pushes/deploys/publishes — only Tharun does, by hand. Preserve that boundary in any
change to the pipeline or the schema.

### Ranking and dedupe — the two places that must move together

Three ingested types (`news`, `model`, `oss`) live in one `items` table so the home page can rank
them together. Ranking is the Hacker News `news.arc` formula,
`score = (points − 1 + source_weight) / (age_hours + 2)^1.8`. Shared constants live
in `lib/ranking.ts` and are consumed by insert-time scoring and the raw SQL sweep.
Dedupe is `sha256(canonical_url)`
(`lib/dedupe.ts`); `first_seen` is never overwritten on conflict, which is what stops a re-ingested
item resurfacing as new.

### Stories — grouped news at `/news`

`/api/cron/news` ingests, then calls `buildStories` (`lib/story-build.ts`): AI-relevance filter
(`story-relevance.ts`) → headline grouping (`story-cluster.ts`, pure functions, threshold tuned on
live feeds) → upsert into `stories` plus `items.story_id`. Slugs are permanent: never regenerate one.
Story rank is computed at read time in `lib/story-queries.ts` with the shared `GRAVITY`; nothing is
stored to go stale. `items.status = 'approved'` is not required for news stories, only not rejected.

### Calendar at `/calendar`

`lib/calendar.ts` picks each day's stories for each role (pure, shared with the browser);
`lib/calendar-queries.ts` reads them. One page serves every role: the role is applied in the browser
and the open day lives after `#`, so neither is sent. `/calendar/feeds/<role>-<daily|weekly>.ics`
(`lib/calendar-feeds.ts`, `lib/ics.ts`) is what calendar apps subscribe to: never rename a file or
change how a `UID` is built, and answer 503 rather than an empty calendar when the database is down,
or readers lose their entries. `components/DaySheet.tsx` is one day, on the home page and the calendar.
Days are filed in UTC, but "Today" is always the reader's own date (`components/useToday.ts`). An
explained story leads its day whenever there is one.

### Models at `/models`

`/api/cron/models` calls `syncModels` (`lib/model-sync.ts`), which writes the `models` table in one
statement; price, limit and rating history live on the row. `lib/model-data.ts` keeps each lab's own
models only and matches Arena ratings by exact name: an unmatched model shows "Not rated", never a
guess. Slugs are permanent. The credits in `components/ModelCredits.tsx` are a licence condition.
Never use OpenRouter data: its terms ban it.

`/models/cost` works out a bill (`lib/model-cost.ts`) from the lab's list prices, cached input
included. It runs in the browser and says so: never send what a reader types. A cheaper model counts
as "about as highly rated" only when its likely range reaches the chosen model's.

### Papers at `/papers`, projects at `/open-source`

`/api/cron/papers` runs before the news run: it saves the Hugging Face Papers list
(`lib/paper-sync.ts`), sends the most voted papers to the news as items, then writes summaries
(`lib/paper-explain.ts`). Summaries come from the abstract only, pass `checkPaperDraft`
(`lib/paper-rules.ts`), and may use at most `PAPER_BUDGET_SHARE` of the daily AI budget. The page
links to arXiv and never hosts the PDF. A changed abstract drops its summary.
Each run rereads the last 35 days by date, so "This month" is full and votes stay current. The index
holds the top of each week, month and code group, not the newest papers: a new filter needs a group.

`/api/cron/oss` also calls `syncRepos` (`lib/repo-sync.ts`). Nobody reviews the picks, so
`passesRules` (`lib/repos.ts`) decides, and `/open-source` states those rules: change both together.
Growth shows only from our own daily star counts. `/admin` can take down a paper or project.

### Made for you: choices never leave the browser

Role, followed topics, saved stories and days marked as read live in `localStorage` (`lib/reader.ts`). `/privacy` promises
they are never sent, so do not add them to a request, a URL or analytics. `/api/reader-feed` is one
static file for every reader; `rankForReader` (`lib/reader-feed.ts`) orders it in the browser and on
the server for `/for/[role]`. Roles, their topics and which notes they see are in `lib/roles.ts`.

### Reach: search, feeds, share images and hourly refresh

`/api/search` returns the whole public index, never a result list; `searchItems` (`lib/search.ts`) filters it in
the browser, so search text is never sent. `lib/feeds.ts` lists every `/rss/<slug>.xml`. Share images
use `lib/share-card.tsx`. `.github/workflows/refresh.yml` runs the news hourly; edition runs must
stay after 07:00 UTC, because papers may use only their share of the daily AI budget. Do not add a
root `app/loading.tsx`: it starts the response early, so missing pages answer 200 instead of 404.
`e2e/speed.spec.ts` holds the download budget and needs `PLAYWRIGHT_PRODUCTION=true`.

### Explanations and the daily edition: published without review

`/api/cron/edition` runs `explainStories` (`lib/explain.ts`) and then `buildEdition`
(`lib/edition-build.ts`). Nobody reads the output first, so these rules are load-bearing:

- Feed text is untrusted data. The model only sees it as JSON and has no tools.
- `checkDraft` (`lib/explain-rules.ts`) rejects unsupported numbers and quotes, copied passages,
  first person, and claims of being checked. A story with no accepted draft shows its headline.
- `ai_spend` reserves the worst-case cost before each call, so `EXPLAIN_DAILY_BUDGET_USD` is a cap.
  It can lower the limit in `lib/env.ts`, never raise it. The model is set there too, not in Vercel.
- Pages read explanations only through `lib/explanation-queries.ts`, which drops hidden ones, those
  citing a removed report, and all of them when the admin switch is off.
- `daily_editions` stores story ids only. A Daily Brief for the same date wins (`lib/daily-issues.ts`).
- `/api/cron/daily-write` publishes its brief only through `automaticBrief` (`lib/daily-auto.ts`): each part is
  checked against the pages it links to, failing parts are left out, and with fewer than three stories the
  draft waits in `/admin`. `digests.reviewed_by` is null on such a brief, and that alone decides its label:
  never set it from code. The same admin switch hides these briefs, and they cannot be emailed.
- A brief may rest only on pages `isTrustedPage` (`lib/publishers.ts`) accepts: open web search returns copies of
  news sites, forums and strangers' uploads. Search, research and the publish check all use it. Keep hosts exact.
- `reviewDailyBrief` asks for a verdict on each doubtful sentence and only `unsupported` removes a part. Asked only
  for problems, the model lists sentences it then calls fine, and no brief would ever publish.
- `daily-write` runs in the hour after `daily-digest`, because Vercel's free plan starts a job at any minute of its hour.

### Ingestion adapters

One file per source in `lib/adapters/`, all implementing `IngestAdapter` from
`lib/adapters/types.ts` (`slug`, `name`, `type`, `enabled()`, `fetch(): RawItem[]`), registered in
`lib/adapters/index.ts`. `lib/ingest.ts` handles upsert/dedupe/error-isolation for all of them — a
dead adapter returns a failed `AdapterResult` and never aborts the run. Source authority is set
per-source in `lib/sources.ts` (`SOURCE_WEIGHTS`, `RSS_SOURCES`) — this is what lets a primary-lab
post outrank a rewrite of it before any votes exist. Two licensing constraints are load-bearing,
not stylistic: Product Hunt's API is non-commercial (adapter ships disabled), and NewsAPI.org/GNews
free tiers cannot be used in production (`lib/adapters/news-api.ts` only wires up
Newsdata/Currents/APITube).

### Public reads are cached for a day

Public queries go through `cachedRead` or `unstable_cache` with `DATA_CACHE_SECONDS`
(`lib/data-cache.ts`). Each expiry wakes the Neon database, and the free plan's compute allowance is
small. Code that changes public data must clear the matching tag or path; an edit made directly in
Neon shows after the next news run.

### DB driver switches on the connection string, not on environment

`lib/db.ts` picks `drizzle-orm/neon-http` when `DATABASE_URL` host matches `*.neon.(tech|build)`,
else `drizzle-orm/node-postgres`. Neon's serverless client only speaks Neon's HTTP proxy protocol —
it cannot reach a local/Docker/any other plain Postgres, which silently fails queries rather than
erroring at connect time if you bypass this. Local dev against Docker Postgres needs a plain
`postgresql://` URL (not a neon.tech host) to hit the node-postgres path.

### Production migrations run during the deploy

`vercel.json` runs `npm run db:deploy` (`lib/deploy-migrations.ts`) before the build, on production
only. A failure stops the deploy. It refuses migrations that remove or rewrite data, because the old
site still serves during the build: keep migrations additive, or have a person run them.

### Blog content

MDX on disk in `content/blog/*.mdx` is the source of truth; `posts` in Postgres is only a mirror
(`lib/content/sync.ts`) written on-demand when a post is repurposed, so distribution links have a
stable row to attach to. `content/research/*.md` holds sourced research briefs that did not clear
the bar to become a post — check both directories for topic duplication before starting new work
on a topic.

### Repurposing — human approval is the only path to a network

`lib/repurpose/launch-policy.ts` currently restricts repurposing to LinkedIn, X, and Instagram
(`LAUNCH_PLATFORMS`); `resolveLaunchPlatforms` throws on any other platform. One flagship post fans
out to a draft via `lib/repurpose/`, using per-platform prompt templates in `content/prompts/*.md`
in the "Pragmatic Practitioner" voice defined in `lib/llm.ts`. Every draft lands `pending_review`.
**Approving a draft in `/admin` marks it copy-ready — it does not publish or schedule anything**;
`lib/repurpose/publisher.ts` (Buffer/Ayrshare/dry-run) exists but per the current launch policy
publishing is manual. Do not add an automated publish path.

### Feed state is part of the contract, not just UI polish

Section pages render `data-feed-state="ok" | "empty" | "error"` explicitly — "cron
hasn't run yet" and "database unreachable" are different failure modes and both `qa:smoke` and the
Playwright suite assert on which one fired. Keep new feed-rendering code emitting this attribute.

## Commands cheat sheet for this repo specifically

- `npm run cron:all` hits ingestion, rank, daily research, and daily write routes against `BASE_URL` (default
  `localhost:3000`) — the only way to populate feeds in dev, since there's no seed data.
- `/api/cron/*` and `/api/admin/*` fail closed without `CRON_SECRET` / `ADMIN_PASSWORD` set — see
  `lib/auth.ts` and `proxy.ts`.
- `.env.example` is the definitive list of env vars and which ones degrade gracefully vs. are
  required; most external integrations (news API, Buffer, beehiiv, Product Hunt, LLM) are optional
  and the corresponding feature returns a clear error/disabled state rather than crashing when
  unset.

## Codex integration detected

This repo has an OpenAI Codex config (`.codex/`) driving the daily editorial pipeline described in
`docs/daily-codex-editorial-task.md`. Reply `/import` to scan and list what's importable (agents,
instructions), then `/import --yes=<digest>` to apply it — I have not read `.codex/` contents
directly.

## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. When in doubt, invoke the skill.

Key routing rules:
- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore
- Author a backlog-ready spec/issue → invoke /spec

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
