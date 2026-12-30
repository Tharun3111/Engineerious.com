# Security

How the site protects itself, read from the code on 2026-12-29. Unticked items below are not confirmed.

## Authentication & authorization
- Auth method: HTTP Basic or Bearer with one admin password, compared in constant time (`lib/auth.ts`). Scheduled jobs use a separate shared secret.
- Roles and what each can access:

  | Role | Can access |
  |---|---|
  | Reader (no account) | Public pages, feeds, and the three public forms: signup, link suggestion, problem report |
  | Admin | `/admin`, `/api/admin/*` and `/api/repurpose` |
  | Scheduler | `/api/cron/*` |

- Every admin route checks the password server-side, even though `proxy.ts` checks it first. There is no ownership
  check, because there is one admin and readers have no accounts.
- Everything fails closed: with no admin password or job secret set, those routes refuse every request.
- Closed pages answer 404 and ask search engines not to index them (`lib/public-launch.ts`).

## Secrets
- Secrets live in environment variables only. Never commit .env. Git ignores every `.env*` file except `.env.example`, which holds names and sample values.
- A secret goes in a request header, never in an address, because addresses are kept in logs.
- Rotate any secret that was ever shared or committed.
- Never start a secret's name with `NEXT_PUBLIC_`: those values are sent to every reader's browser.

## Input & data
- Validate and sanitize all input on the server. POST bodies have a size limit, must be JSON, and are refused when a browser sends them from another site (`lib/request-safety.ts`). Zod then checks the fields.
- Parameterized queries only; no string-built SQL. Drizzle does this. The one `sql.raw` call uses a fixed number.
- Escape user content when rendering. React does this. Raw HTML is used in three places: the theme script, structured data (`components/JsonLd.tsx`), and diagrams, which Mermaid draws in strict mode.
- Links from outside must be `http` or `https` (`lib/editorial-safety.ts`).
- Text from news feeds and papers is untrusted. The AI model receives it as data, has no tools, and a program checks
  what it writes before it is published (`lib/explain-rules.ts`, `lib/paper-rules.ts`).
- AI spending on explanations and summaries is reserved before each call and stops at a daily limit (`lib/ai-budget.ts`).
- Personal data kept: newsletter addresses, an optional address with a suggested link, and anything a reader types in a
  note. Rate-limit counters hold keyed hashes, never network or email addresses.
- A reader's role, topics, saved stories and search text stay in the browser. `/privacy` promises this.
- Every page is sent with headers that block framing, content-type guessing, plugins, and forms that post elsewhere (`next.config.ts`).
  They do not restrict scripts: that needs a new code on every request, which would rule out cached pages.

## Checklist before launch
- [x] HTTPS everywhere. Checked on the live site on 2026-12-29: plain HTTP redirects, and browsers are told to use HTTPS.
- [ ] Rate limiting on auth and public endpoints. The public forms have it (`lib/public-rate-limit.ts`). TODO: confirm the rest.
- [x] CORS restricted to known origins. The site sends no CORS headers, so browsers do not let other sites read its responses.
- [x] Dependencies audited. CI fails on a high or critical advisory. None on 2026-12-29.
- [ ] Backups enabled and restore tested. TODO: check in Neon, then restore once as a test.

## Reporting a flaw
- Contact: open <https://engineerious.com/email>, which starts an email to the editor. Please do not post the details in a public issue.
- Response target: TODO
