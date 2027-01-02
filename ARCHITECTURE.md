# Architecture

How Engineerious is put together, read from the code on 2026-12-29. `CLAUDE.md` holds the detailed rules for
each area.

## Stack
- Frontend: Next.js 16 (App Router), React 19, TypeScript 5, Tailwind CSS 4
- Backend: Next.js route handlers and server components, on Node.js 24
- Database: PostgreSQL through Drizzle ORM. Neon in production, any plain PostgreSQL locally.
- Auth: none for readers. One admin password for `/admin`, one shared secret for scheduled jobs.
- Hosting: Vercel, with Vercel Cron for daily jobs and GitHub Actions for hourly news
- AI: Claude Haiku 5.5 through the Anthropic API. The model is set in `lib/env.ts`. OpenAI is a fallback for private
  drafts only, never for story explanations or paper summaries.
- Email: Resend, for the newsletter
- Analytics: Vercel Web Analytics, page views only

## Request flow
Reading a page:

Reader -> `proxy.ts` (on the paths it covers: rejects malformed addresses, closed pages and unsigned admin requests)
-> page in `app/` -> query in `lib/*-queries.ts` -> Next.js data cache -> database

Filling the site:

Scheduler -> `/api/cron/*` -> one adapter per source in `lib/adapters/`, or a sync in `lib/*-sync.ts` -> database
-> clears the cache for the pages that changed

Explaining a story:

`/api/cron/edition` -> `lib/explain.ts` reserves money from the daily budget -> Anthropic API ->
`lib/explain-rules.ts` checks the draft -> database -> page, with an AI label

Changing something as the admin or through a public form:

Browser -> `/api/*` -> size, origin and content checks -> password or rate limit -> database

Choices such as a role, followed topics and saved stories never enter this flow. They stay in the browser.

## Folder structure
```
app/                 pages, layouts, share images, and route handlers under app/api
components/          React components, and the hooks that go with them (use*.ts)
lib/                 all logic: queries, syncs, rules, AI calls, ranking
  adapters/          one file per outside news source
  content/           reading and checking MDX articles
  repurpose/         social post drafts
db/                  schema.ts and migrations/
content/             articles, handbook, AI prompts and research notes
scripts/             command-line tools
tests/               unit and database tests (Vitest)
e2e/                 browser tests (Playwright)
docs/                launch runbook, voice guide, growth plan, brand
public/              static files
proxy.ts             runs before the pages and admin routes it lists
```

There is no `src/` folder and no `services/` folder.

## Dependency rules
- UI components never call the database directly. Files in `components/` import only types from `db/schema.ts`.
- Business logic lives in `lib/`, not in components. `lib/` never imports from `app/` or `components/`.
- Shared types in one place; no duplicate type definitions. Database types come from `db/schema.ts`; other types sit beside the code that owns them in `lib/`.
- External calls do not share one client. Each news source has its own adapter behind the `IngestAdapter` type, and
  `lib/ingest.ts` handles their errors, so one dead source never stops a run.
- Read environment variables through `lib/env.ts`. A few places read `process.env` directly, such as the launch switch and build checks.
- Public database reads go through `cachedRead` or `unstable_cache` and last a day. Code that changes public data
  must clear the matching tag.
- The ranking constants in `lib/ranking.ts` are shared by the insert code, the SQL in the daily rank job and the story list. Change them there only.

## Key decisions
Dates come from the documents or from git. "By 2026-08-10" means it is in the oldest commit that has the file.

| Decision | Why | Date |
|---|---|---|
| News, models and open source share one `items` table | So the home page can rank them together | By 2026-08-10 |
| Rank with the Hacker News formula, with source weight in place of votes | Items rank sensibly before anyone votes | By 2026-08-10 |
| Pick the database driver from the address, not the environment | Neon's client can only reach Neon | By 2026-08-10 |
| Story explanations and the automatic edition publish without review, always labelled as AI | The site stood empty while everything waited for approval | 2026-12-24 |
| Daily Briefs do too, after unsupported parts are left out | Owner's decision; a held brief falls back to the automatic edition | 2027-01-01 |
| Articles, newsletters, social posts and "verified" marks still need a person | A verified mark must name the person who checked the work | 2026-12-24 |
| Shared pages carry the Engineerious name only | The publication is the public face of the site | 2026-12-24 |
| Use Claude Haiku 5.5 for explanations | A thirteenth of Sonnet's cost, with 8 of 12 test stories accepted against 9 | 2026-12-25 |
| Reader choices stay in the browser | `/privacy` promises they are never sent | 2026-12-24 |
| Cache public reads for a day | Each expiry wakes the database, and the free allowance is small | 2026-12-24 |
| Production updates its own database during a deploy, additions only | The old site still serves while the new one builds | 2026-12-24 |
| Fix the AI model in the code and cap spending at 5 cents a day | A forgotten setting cannot raise the bill | 2026-12-28 |
| Never use OpenRouter data | Its terms do not allow it | 2026-12-24 |
