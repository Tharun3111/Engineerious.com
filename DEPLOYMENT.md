# Deployment

`docs/launch-runbook.md` has the detailed steps for publishing, newsletters and the launch checks.

## Environments
| Env | URL | Branch |
|---|---|---|
| Production | <https://engineerious.com> | main |
| Staging | None. TODO: confirm in Vercel whether other branches get a preview. | any other branch |
| Local | <http://localhost:3000> | any |

## Build & deploy
- Build command: `npm run db:deploy && npm run build` on Vercel, from `vercel.json`. Locally, `npm run build`.
- Deploy steps:
  1. Run the checks in TESTING.md.
  2. Push to `main`. Vercel builds and publishes it.
  3. Run `BASE_URL=https://engineerious.com npm run qa:smoke`.
  4. Check that CI passed. Vercel does not wait for it, so a failing change can already be live.
- Required environment variables (names only, no values):
  - `DATABASE_URL`
  - `CRON_SECRET`: also a GitHub repository secret with the same value, for the hourly news
  - `ADMIN_PASSWORD`
  - `MUTATION_RATE_LIMIT_SECRET`: without it, signups are not saved and problem reports are refused
  - `NEXT_PUBLIC_SITE_URL`
- Needed for one feature each:
  - AI: `ANTHROPIC_API_KEY`, `EXPLAIN_DAILY_BUDGET_USD` (can lower the limit, never raise it), `OPENAI_API_KEY`, `OPENAI_MODEL`
  - Newsletter: `RESEND_API_KEY`, `RESEND_SEGMENT_ID`, `RESEND_FROM_ADDRESS`, `NEWSLETTER_POSTAL_ADDRESS`, `NEXT_PUBLIC_BEEHIIV_EMBED_URL`
  - Sources: `GITHUB_TOKEN`, `HF_TOKEN`, `PRODUCTHUNT_TOKEN`, `NEWS_API_PROVIDER`, `NEWS_API_KEY`
  - Private Daily Brief: `TAVILY_API_KEY`, `FINNHUB_API_KEY`, `TWELVEDATA_API_KEY`
  - Contact links: `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_LINKEDIN_URL`, `NEXT_PUBLIC_GITHUB_URL`, `NEXT_PUBLIC_TWITTER_URL`, `NEXT_PUBLIC_INSTAGRAM_URL`, `NEXT_PUBLIC_COFFEE_URL`
  - Social posting, not in use because posts are made by hand: `BUFFER_TOKEN`, `BUFFER_CHANNEL_*`, `AYRSHARE_API_KEY`
  - Search engines: `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `INDEXNOW_KEY`
  - Switches: `PUBLIC_RESEARCH_ENABLED`, `INGEST_REQUIRE_APPROVAL`
- `.env.example` explains each one. Which are set in Vercel: TODO, not visible from the code.
- Names starting with `NEXT_PUBLIC_` are fixed when the site is built, so changing one needs a new deploy.

### Scheduled jobs
- Vercel runs eight jobs a day between 07:00 and 10:00 UTC (`vercel.json`). API-DOCUMENTATION.md lists them.
- GitHub Actions asks for fresh news every hour, and for new explanations at 13:00, 16:00, 19:00 and 22:00 UTC (`.github/workflows/refresh.yml`). GitHub may start these late or skip some.

## Database migrations
- Run before/after deploy: before the build, automatically, in production only. A failure stops the deploy and the current site stays up.
- Command: `npm run db:deploy` on Vercel, `npm run db:migrate` by hand
- Only additions run by themselves. A migration that drops, deletes, renames or changes a column type stops the deploy until a person has reviewed it and run it by hand.

## Rollback
- How to roll back code: `git revert <commit>`, then push to `main`. Vercel can also bring back an earlier deployment from its dashboard. TODO: neither has a written, practised procedure.
- How to roll back a migration: there are no undo scripts. Automatic migrations only add things, so older code keeps working with the newer database. To undo one, write a new migration. For lost data, restore from a Neon backup. TODO: confirm how far back Neon keeps them.

## Monitoring
- Error tracking: none in the code
- Uptime check: TODO, none in the code
- Logs: Vercel's function logs. Each scheduled job also returns a report of what it did. GitHub Actions keeps the logs of the hourly runs.
- Alerts go to: TODO. A failed hourly run shows as a failed workflow in GitHub.
