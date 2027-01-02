# API Documentation

Written from the route files in `app/api` on 2026-12-29. These routes serve the site itself. They are not
offered as a public API, so they can change without notice. The feeds at the end are meant for other apps
and keep their addresses.

## Base
- Base URL: `https://engineerious.com` (local: `http://localhost:3000`)
- Auth:

  | Routes | Who may call | How |
  |---|---|---|
  | `/api/search`, `/api/reader-feed`, `/api/report`, `/api/submit`, `/api/subscribe` | anyone | none |
  | `/api/cron/*` | the scheduler | `Authorization: Bearer <CRON_SECRET>` |
  | `/api/admin/*`, `/api/repurpose` | the admin | HTTP Basic (any user name) or Bearer, with `ADMIN_PASSWORD` |

  There are no reader accounts and no session cookies. A secret is never accepted in the address.
- Content type: `application/json` for every POST. Anything else gets 415.

## Response format
There is no shared `data` wrapper. Each route returns its own fields.

Success: `{ "ok": true, ... }` from the public forms and admin actions. Reads and most scheduled jobs return their own shape.
Error: `{ "error": "A sentence." }`, with `"ok": false` from the public forms and some scheduled jobs. Some admin errors add
`issues` or the current version. For `/api/admin/*` without a sign-in, `proxy.ts` answers in plain text before the route runs.

## Status codes
200 OK, 400 validation, 401 not signed in, 403 request from another site, 404 not found, 409 changed since you
loaded it or not allowed in this state, 413 body too large, 415 wrong content type, 429 too many requests,
500 server error, 502 an outside source or the AI provider failed, 503 not configured or not available right now

201 is not used.

## Endpoints

### GET /api/search
The whole public search index. The browser filters it, so what a reader types is never sent.
- Query: none
- Response 200: a list
```json
[{ "id": "", "kind": "story", "href": "/news/...", "title": "", "description": "", "label": "", "keywords": [] }]
```
- `kind` is one of `writing`, `daily`, `signal`, `topic`, `project`, `concept`, `framework`, `model`, `story`, `catalogue`, `paper`, `repo`.
- A source that fails adds no results; the rest still come back. Never cached by browsers.

### GET /api/reader-feed
One file, the same for every reader. The browser puts it in order for a role and followed topics.
- Query: none
- Response 200:
```json
{ "createdAt": "2026-12-28T16:31:17.966Z", "entries": [{ "story": {} }] }
```
- Errors: 503. Rebuilt at most every 5 minutes. The entry type is `ReaderEntry` in `lib/reader-feed.ts`.

### POST /api/report
A reader says something is wrong with a story or a paper summary.
- Body: `reason` (`wrong`, `misleading`, `grouping`, `rights` or `other`), exactly one of `storyId` (number) or
  `paperId` (arXiv number), and an optional `note` of up to 500 characters
- Response 200: `{ "ok": true }`
- Errors: 400, 404 when the page is hidden or gone, 429 with `Retry-After`, 503

### POST /api/subscribe
Saves a newsletter signup, then tries to add it to the email provider.
- Body: `email`
- Response 200: `{ "ok": true }`. The answer is the same for a new address, a known one, and one over the limit,
  so nobody can find out who has subscribed.
- Errors: 400, 502 when the address could not be saved

### POST /api/submit
Suggests a link. Answers 404 unless `PUBLIC_RESEARCH_ENABLED` is exactly `true`.
- Body: `type` (`news`, `model` or `oss`), `title` (3 to 200 characters), `url`, optional `note` (up to 280
  characters), optional `submitterEmail`
- Response 200: `{ "ok": true }`
- Errors: 400, 404, 429 with `Retry-After`, 503

The three public forms also accept `company`, a field hidden from people. If it is filled in, the request
gets `{ "ok": true }` and nothing is saved.

### POST /api/repurpose
Drafts social posts from a published article. Uses the AI provider, so each call costs money. Publishes nothing.
- Body: `slug`, optional `platforms` (`linkedin`, `x`, `instagram`)
- Response 200: `{ "slug", "generated", "failed", "results", "next" }`
- Errors: 400, 401, 404, 409 when the article is not published, 500, 503 when no AI key is set

### GET /api/cron/*
Each takes no input and returns a report of what it did. All answer 401 without the secret, or when
`CRON_SECRET` is not set. Times are UTC, from `vercel.json`.

| Route | Runs | What it does | Failure |
|---|---|---|---|
| `/api/cron/papers` | 07:00 | Saves popular papers, sends the top ones to the news, writes AI summaries | 502 |
| `/api/cron/news` | 08:00, and hourly from GitHub Actions | Collects news and groups it into stories | 500 grouping, 502 a source |
| `/api/cron/models` | 08:15 | Refreshes the model catalogue and Hugging Face items | 502 |
| `/api/cron/oss` | 08:30 | Refreshes open-source projects | 502 |
| `/api/cron/rank` | 08:45 | Recalculates scores for the last 60 days | 500 |
| `/api/cron/daily-digest` | 09:00 | Researches the Daily Brief, using AI | 500 |
| `/api/cron/daily-write` | 10:20 | Writes and checks the Daily Brief, using AI, then publishes it with an AI label or holds it for `/admin` | 500 |
| `/api/cron/edition` | 10:00, and 13:00, 16:00, 19:00, 22:00 from GitHub Actions | Explains the top stories with AI and picks the day's edition | 500, or 502 for the AI provider |

A 502 from `news`, `models` or `oss` means at least one source failed. The others were still saved.

### POST /api/admin/*
All need the admin password and answer 400 for a bad body. Ids are numbers.

| Route | Body |
|---|---|
| `/api/admin/items` | `id`, `action`: `approve` or `reject` |
| `/api/admin/stories` | `id`, `action`: `hide` or `restore` |
| `/api/admin/explanations` | `action`: `hide` or `restore` with `storyId`; `switch` with `enabled`; `resolve` with `reportId` |
| `/api/admin/listings` | `target` (paper or project, by link or name), `action`: `hide` or `restore` |
| `/api/admin/submissions` | `id`, `action`: `accept` or `reject` |
| `/api/admin/curated-ai` | `id`, `action`: `publish` with `expectedSourceVersion`, `title`, `summary`, `category`, `topicSlugs`, `whyItMatters`; or `unpublish` with `expectedCurationVersion` |
| `/api/admin/digests` | `id`, `expectedVersion`, `action`: `save` (with `draft`), `review`, `confirm_take`, `publish` or `reject`; `take_down` removes a brief that published without review and takes no version; `approve` is for old drafts only and takes no version |
| `/api/admin/newsletters` | `id`, `expectedVersion`, `action`: `prepare`, `save` (with `subject`), `approve`, `reopen`, `send` or `reconcile` |
| `/api/admin/repurpose` | `id`, `action`: `save`, `approve` or `reject`, optional `draft` |
| `/api/admin/subscribers` | `id`, `action`: `retry_sync` |

`send` is the only action that sends email. Approving a social draft marks it ready to copy and posts nothing.

### GET /api/admin/digests/[id]/evidence
The research stored behind a Daily Brief.
- Errors: 400, 401, 404

### Feeds for other apps
| Address | What it is |
|---|---|
| `/rss.xml` | Articles and one Daily issue per date |
| `/rss/<name>.xml` | `news`, `papers`, each topic (`models`, `agents`, `tools`, `research`, `business`, `policy`, `security`, `hardware`) and each role (`engineer`, `tech-lead`, `manager`, `curious`) |
| `/calendar/feeds/<role>-<daily or weekly>.ics` | A calendar to subscribe to |

The calendar feeds and `/rss/<name>.xml` answer 503 during an outage, never an empty file, so apps keep what they have.

## Rules
- Validate every input on the server. Every POST body goes through `readBoundedJsonMutation`
  (`lib/request-safety.ts`) and then a strict Zod schema.
- Body limits: 4 KB for `subscribe`, 16 KB for `report` and `submit`, 256 KB for the admin and `repurpose`.
- Limits per network address: 10 signups in 15 minutes; 5 reports and submitted links together in an hour.
  Also 3 signups an hour per email address.
- Every admin route checks the password itself, as well as `proxy.ts`.
- Never return secrets or internal fields. `/api/search` returns public content only.
- Never send a reader's role, topics, saved stories or search text to the server.
- Never rename a feed or change how a calendar entry's `UID` is built: readers would lose their entries.
