# Launch runbook

## Brand

Shared surfaces (navigation, footer, home, metadata, share images, RSS, email) carry the
Engineerious name only. The author's name appears on `/about` and on work they personally sign or
review. `tests/site-identity.test.tsx` and `e2e/brand-flow.spec.ts` enforce this.

Decided 2026-12-24: AI explanations on news stories and the automatic daily edition publish without
review, always with an AI label. Daily Briefs joined them on 2027-01-01. Articles, the editor's take,
newsletter sending, social posting, and marking anything "verified" stay manual.

## Database migrations

Vercel's build command (`vercel.json`) runs `npm run db:deploy` before every production build. It
applies all pending files in `db/migrations` in one transaction. If one fails, nothing changes, the
deploy stops, and the current site stays live. Preview builds never change the database.

The old site keeps serving while the new one builds, so an automatic migration may only add things.
One that drops, deletes, renames, or changes a column type stops the deploy. Review it, run
`DATABASE_URL='...' npm run db:migrate; echo "exit $?"` by hand (0 means it worked; the tool erases
its own success message), then redeploy.

## AI explanations and the automatic edition

1. Set `ANTHROPIC_API_KEY` in Vercel. Without it, stories and editions show headlines only.
2. `/api/cron/edition` runs at 10:00 UTC, after the news cron. Vercel's free plan may start a job up
   to an hour late, so keep two hours between them. Its response says how many explanations were
   written, rejected, or left waiting, and why. A 502 means the key, credit, or model name is wrong.
3. `EXPLAIN_DAILY_BUDGET_USD` caps spending per UTC day. The default, 0.05, is also the most it
   allows; raise it in `lib/env.ts`. `0` turns explanations off.
4. In `/admin`: hide the AI text on one story, turn all AI text off, and close readers' reports.
   Hiding a story also removes it from past editions. All of these take effect at once.
5. Reports need `MUTATION_RATE_LIMIT_SECRET`. Without it the form fails closed and points readers
   to `/corrections`.

## Public release boundary

The launch boundary has two tiers:

- `/resources` is always closed with a 404 and an `X-Robots-Tag: noindex, nofollow` header. It is
  placeholder content. An environment flag cannot open it.
- `/models` publishes automatically. `/api/cron/models` refreshes it from models.dev (MIT) and the
  Arena leaderboard dataset (CC BY 4.0; the credit on every model page is required). A rating
  shows only on an exact name match. If a source fails, the last good data stays and the run
  reports it: 502 for the catalogue, `ratingsError` for ratings.
- `/news` publishes automatically. `/api/cron/news` ingests feeds, `lib/story-relevance.ts`
  drops items that are not about AI, and `lib/story-build.ts` groups the rest into stories.
  Pages show a headline, a short attributed excerpt, and links. Hide a story in `/admin` to take
  it down at once; rejecting an item removes it from its story.
- The news refreshes every hour once the GitHub repository secret `CRON_SECRET` matches the value in
  Vercel (`.github/workflows/refresh.yml`). Without the secret the workflow does nothing and the news
  refreshes once a day. Each run wakes the database for a few minutes; if Neon's monthly allowance
  runs low, change the `cron` line to run less often. GitHub pauses scheduled workflows after 60
  days without activity in the repository: re-enable it under Actions > Refresh.
- `/for/[role]` pages publish with the news and ask search engines to index them only once three of
  their stories have AI notes. `/you` is never indexed: it shows what is stored in the visitor's browser.
- `/papers` publishes automatically. `/api/cron/papers` (07:00 UTC) reads the Hugging Face Papers
  list, links each paper to arXiv, and summarises abstracts within 30% of the daily AI budget. If
  the list is down the last papers stay and the run returns 502.
- `/open-source` publishes automatically. `/api/cron/oss` lists GitHub projects that pass the rules
  in `lib/repos.ts`. Star growth appears after three days of our own counts. `GITHUB_TOKEN` is
  optional and raises GitHub's request limit.
- Take down one paper or project in `/admin` under "Papers and open-source projects", by link or name. It stays
  down through later runs.
- `PUBLIC_RESEARCH_ENABLED` gates `/open-source/*` item pages, `/submit`, and `/pillars/*`.
  Only the exact value `true` opens them. The default and recommended pre-review
  setting is `false`.

The same policy is applied to public data reads: Archive sees no News or Model items,
and it sees approved Open Source rows only while the research gate is open. A direct
POST to `/api/submit` also returns 404 while the gate is closed.

## Publishing a post

1. Verify every first-person claim and source.
2. Set `authenticityStatus: verified` and include `reviewedBy` and `reviewedAt` in the post frontmatter.
3. Keep AI provenance accurate in `origin`; do not describe AI-generated work as firsthand experience.
4. Run `npm run typecheck`, `npm run lint`, `npm run test:coverage`, and `npm run build` before deployment.

## The Daily Brief

A brief publishes by itself each morning, labelled AI-generated. `/admin` lists these under
"AI-written briefs on the site", and "Take down" removes one at once. Turning AI text off in `/admin`
hides them all. When a brief does not pass the checks, it waits in `/admin` with the reason, and the
automatic edition stays on the site.

To publish a held brief yourself, marked "Human approved":

1. Find it under "Daily Brief editor" in `/admin`.
2. Open the digest in `/admin`, inspect the lazily loaded findings and raw evidence, and edit any
   factual field that needs correction. Source URLs must exactly match gathered HTTP(S) evidence.
3. Save the revision and run factual review again after any factual edit. A review with grounding,
   voice, or generic-content flags is not publishable.
4. Write the Editor's take yourself, save it, then explicitly confirm that exact saved text. Editing
   it later invalidates the confirmation.
5. Select `Publish Daily`. Publication locks the digest and atomically copies the reviewed draft
   into the immutable `daily_published` snapshot. A stale editor, rejected digest, changed review
   hash, or changed Take hash fails closed.

Any published brief replaces the automatic edition for its date. Drafts are never public. Editions with
fewer than three explained stories are `noindex`, and so is `/daily` until something is indexable.
Publishing does not send a newsletter, and only a brief you approved can become one.

## Publishing a curated AI signal

1. Approve the ingestion candidate. This is moderation only and does not expose it publicly.
2. In the Curated AI desk queue, verify the outbound source and every displayed source fact.
3. Rewrite the title and summary, choose a category, tag only exact RAG/Agents/MCP membership,
   and write the engineering consequence in “Why it matters.” Never copy the ingestion AI note.
4. Publish the curated snapshot. If any reviewed source input changed while the form was open,
   reload and review the new version; the API deliberately returns a conflict.
5. To revise public copy, unpublish first and create a new reviewed snapshot. Public copy is never
   edited in place.

The AI desk, homepage, search, topic maps, and sitemap read immutable curated snapshots only.
Live score may reorder them, but cannot change their prose or attribution. A topic route is linked
or indexed only after one verified Writing entry or three explicitly tagged curated signals.

## Public mutation abuse boundary

`/api/subscribe` and `/api/submit` use durable Postgres fixed-window counters before any
subscriber, provider, or submission mutation. Subscribe consumes a per-client counter (10 per 15
minutes) and a per-normalized-email counter (3 per hour) together. Submit consumes a per-client
counter (5 per hour). The database function acquires transaction-level advisory locks for every
requested dimension in deterministic hash order, rechecks them after locking, then increments all
dimensions or none. Concurrent requests cannot race an allowance, partially burn an unrelated
quota, or deadlock by acquiring overlapping dimensions in a different order. The function validates
PostgreSQL's default `READ COMMITTED` isolation so the post-lock check always sees the preceding
caller's commit; a non-default isolation setting fails closed.

The database receives only domain-separated HMAC-SHA256 identity digests. It never receives raw
client addresses or signup addresses for rate limiting. Generate a stable key with
`openssl rand -hex 32` and set it as the server-only `MUTATION_RATE_LIMIT_SECRET` in every Vercel Preview and
Production environment. `db/migrations/0010_bent_susan_delgado.sql` must be applied before deploying
the routes; production builds do this themselves, elsewhere use `npm run db:migrate`. If the key, trusted forwarding address, database, or migration is
unavailable in production, the mutation fails closed. Subscribe still returns its ordinary generic
success receipt so limiter health and subscriber/opt-out state cannot be enumerated; Submit returns
429 when limited and 503 when enforcement is unavailable. Keep Vercel's overwritten forwarding
headers intact, or configure any replacement trusted proxy to overwrite `x-forwarded-for`.

## Newsletter

Postgres is the durable subscriber capture and sync ledger. Resend (`lib/resend.ts`) remains
authoritative for provider-side unsubscribe state. A valid signup is stored before provider work,
even when Resend is absent or temporarily unavailable. Every accepted public request returns the
same generic receipt; new, existing, pending, and provider-opted-out states are never exposed.
Duplicate public submissions do not mutate known provider contacts or reactivate an opt-out.
Resubscription needs a future email-ownership confirmation flow. Provider sync details remain in
the authenticated admin queue.
Beehiiv remains only an optional passive embed (`NEXT_PUBLIC_BEEHIIV_EMBED_URL`).

Approving or publishing a Daily Brief never sends email. Operate the separate outbox in `/admin`:

1. Prepare a newsletter from a valid published structured Daily snapshot.
2. Save the subject and review the exact sandboxed preview.
3. Approve the exact subject and deterministic HTML.
4. Clear the Subscriber delivery repair queue. Retry one unsynced captured address at a time. This
   admin retry never touches an address that already has a Resend contact ID, so it cannot override
   a provider-side unsubscribe.
5. Confirm Send newsletter. The server creates and persists a provider draft before issuing the
   separate send request.
6. If the outbox remains `sending` or `queued` and has a stored broadcast ID, use Reconcile
   provider. If no ID was recorded after an uncertain creation response, inspect Resend manually.
   Never click Send again or create a replacement after an uncertain response.

Broadcasts require `NEWSLETTER_POSTAL_ADDRESS` plus the configured Resend sender and segment. Every
broadcast includes the provider unsubscribe link. Delivery fails closed when any required value is
absent.

## Public distribution, search metadata, and privacy

- Share controls always use a permanent public URL. The rolling `/daily` page shares its immutable
  `/daily/YYYY-MM-DD` edition; native Web Share falls back to copying that URL, while email,
  LinkedIn, and X remain user-initiated links.
- Dated Daily metadata, structured data, and its social image use the same `getIssue` lookup as the
  page. An unpublished or malformed date returns 404 instead of exposing draft text through a
  preview image.
- `/rss.xml` contains verified Writing plus one Daily issue per date; automatic editions say so. Publication revalidates
  the feed. Sitemap `lastmod` values come from real publication or curation instants; static pages
  omit the field rather than claiming the deployment time is a content edit.
- `/rss/<slug>.xml` serves one feed for all news, for papers, for each topic and for each role
  (`lib/feeds.ts`). AI-written text in a feed is labelled there too. An outage answers 503, so feed
  readers keep what they have.
- Share images for stories, models, papers and roles come from `opengraph-image.tsx` beside each page.
- Return visits are counted as page views of `/-/returning`, at most once per browser per day. The
  browser keeps the date of its last visit and sends only that page view. Browsers that ask not to be tracked are
  not counted. Signup numbers are in `/admin`.
- Base Vercel Web Analytics accepts pageviews only. The client boundary strips query strings and
  fragments, drops `/admin`, and rejects custom events. Search text and newsletter addresses are
  never analytics properties. Keep `/privacy` accurate before adding any new measurement tool.

## Distribution (LinkedIn + X + Instagram)

Generate LinkedIn, X, or Instagram copy from a verified post, approve it in the admin queue, then publish it manually. Approval marks content copy-ready; it does not schedule or publish anything.

## Deployment verification

Run the following against the Vercel preview and production URLs:

```bash
BASE_URL=https://example.vercel.app npm run qa:smoke
BASE_URL=https://example.vercel.app npm run test:e2e
```

With `PUBLIC_RESEARCH_ENABLED=false`, run smoke QA with `QA_GATE_CLOSED=true` and
confirm Open Source, Submit, and pillar routes return 404. With the flag set to
`true`, confirm those three route families return 200 and rerun without
`QA_GATE_CLOSED`. In both states, confirm Resources returns 404;
News, Models, Blog, Daily, and Archive return 200; and the sitemap contains none of the always-closed
or utility routes. `/daily` appears in the sitemap only after a valid published snapshot exists;
`/ai` and topic hubs appear only after their reviewed-content thresholds are met. Confirm unknown
topic slugs return a literal 404 and `/api/search` contains public kinds only.
Before exercising public POST routes, verify migration `0010_bent_susan_delgado.sql` is applied and
`MUTATION_RATE_LIMIT_SECRET` is present in both Preview and Production. A missing prerequisite
must prevent subscriber/provider/submission writes, not silently bypass rate limiting.
