# Testing

## What to test
- Core user flows end to end: read a story and open its sources, choose a role, save a story, search, compare models, work out a cost, use the calendar
- Auth: right password, wrong password, no password set, and the same three for the job secret. There is no login page or session to expire.
- Forms: valid input, invalid input, empty submit, too many requests, and the hidden field that catches bots
- API errors: database down, an outside source down, the AI provider failing or out of budget. Offline use is not supported, so it is not tested.
- Empty states and first-run experience: a list with nothing in it must look different from a list that failed (`data-feed-state`)
- Two things happening at once, such as two jobs or two admin edits. `tests/race-db.ts` slips a change in just before a chosen SQL statement.
- Accessibility (axe, WCAG 2 A and AA), dark theme, narrow phones, and download size

## Test types
- Unit: Vitest, in `tests/`. Components render in jsdom.
- Integration: Vitest against a real local PostgreSQL, in `tests/*-postgres.test.ts` and a few others
- E2E: Playwright, in `e2e/`, at desktop and phone size, both in Chromium. No Safari or Firefox.
- Smoke: `scripts/qa-smoke.mjs` asks a running site for its main pages and checks the answers

## Commands
- Run all tests:
  ```bash
  export TEST_DATABASE_URL=postgresql://postgres@localhost:5432/engineerious_test
  DATABASE_URL=$TEST_DATABASE_URL npm run db:migrate   # first time, and after a new migration

  npm run lint
  npm run typecheck
  npm run test:coverage

  export DATABASE_URL=$TEST_DATABASE_URL
  npm run test:e2e:seed
  npm run test:e2e:production                          # builds, then runs the browser tests
  ```
- Run one file:
  ```bash
  npx vitest run tests/frontmatter.test.ts
  npx playwright test e2e/news.spec.ts --project=mobile
  ```
- Check a running site: `BASE_URL=https://engineerious.com npm run qa:smoke`

The database must be on this machine and its name must end in `_test`; the tests refuse any other. Without
`TEST_DATABASE_URL` the database tests skip and the coverage check fails. Browser tests need the sample data
loaded before the build. The first time, run `npx playwright install chromium`.

## Rules
- Every bug fix gets a regression test.
- Do not merge with failing tests. Nothing enforces this: `main` accepts direct pushes, and Vercel deploys without waiting for CI. Run the tests before pushing.
- Test on mobile viewport before calling UI done.
- Coverage is 100% of statements, branches, functions and lines, scripts included. Do not add ignore comments or exclusions. If a branch cannot be reached, remove it.
- Download limits for each main page, from `e2e/speed.spec.ts`: scripts 200 KB, styles 20 KB, fonts 70 KB, page 60 KB.
- CI (`.github/workflows/ci.yml`) runs on every push to `main` and every pull request: dependency audit, migration checks, lint, types, unit tests with coverage, build, then browser tests.
