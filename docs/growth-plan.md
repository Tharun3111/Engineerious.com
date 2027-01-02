# Growth plan — reaching AI engineers as a solo writer

Written 2026-12-13. Owner: Tharun. Review every 30 days against the scorecard at the bottom.

## Diagnosis

The platform is done; the publication is not. Engineerious has a Daily Brief pipeline, a curated
AI desk, newsletter outbox, rate-limited subscribe, RSS, sitemap, topic maps, and repurposing —
and **zero published posts** in `content/blog/`. Topic hubs stay dark until verified Writing
exists. Reach comes from shipped writing plus distribution, not more features.

Superseded 2026-12-24: the earlier "no new features" rule is lifted. Engineerious is being widened
into one place to understand AI for engineers, leads, managers, and curious readers, shipped in
tested phases. The writing cadence and distribution advice below still apply.

## Positioning

One line: *production AI engineering, verified — what broke, what fixed it, measured.*

The three pillars (`lib/pillars.ts`) stay: eval-first, MCP in production, production RAG/MLOps.
The edge versus aggregator newsletters is the provenance contract the site already enforces:
primary sources, tested status, named reviewer. Say that on every post, not just on
`/editorial-standards`.

## Cadence a solo engineer can hold

| Slot | Output | Time | Tool |
| --- | --- | --- | --- |
| Weekly (Tue) | 1 flagship `article` or `field_note` from real work | 3–4 h | `npm run post:new` → write → `post:check` → `post:ship` |
| Daily | Daily Brief, published automatically with an AI label | 2 min | Skim it on `/daily`; take it down in `/admin` if it is wrong |
| Same day as flagship | LinkedIn post + X thread | 30 min | `/admin` → Repurpose → edit → post by hand |
| Weekly (Fri) | Newsletter from best Daily + flagship | 20 min | `/admin` newsletter outbox |
| Ad hoc | `model_note` within 24 h of a major model/tool release | 1 h | `post:new --format model_note` |

Minimum viable week if time collapses: one `field_note` + one X thread. Never zero.

## Content backlog — first 8 flagships

Pick from real work only; the frontmatter guard blocks invented experience.

1. MCP: auth scoping and token pass-through at a gateway — where the spec leaves gaps.
2. MCP: a hung tool call — timeouts, cancellation, and isolating one bad server.
3. Eval-first: building an offline eval set from production traces, with the numbers.
4. Eval-first: LLM-as-judge calibration — agreement rate against human labels.
5. RAG: evaluating retrieval separately from generation (recall@k before answer quality).
6. RAG: index freshness — what stale chunks cost and how to detect them.
7. Agent security: the Hugging Face agent incident brief (`content/research/2026-08-10-…`) turned
   into a verified post with a reproduction.
8. Build log: how this site enforces provenance in its schema (it is real, it is yours, it ships
   today — good first post).

Start with #8: no new experiment needed, and it explains why readers should trust the rest.

## Distribution — where AI engineers actually read

| Channel | Role | Action |
| --- | --- | --- |
| X | Fastest reach among AI builders | Thread per flagship (now copy-ready in `/admin`); reply under lab release posts with a substantive point + link only when relevant |
| LinkedIn | Hiring managers, enterprise engineers | One post per flagship; native text, link in first comment |
| Hacker News | Spikes for deep technical posts | Submit flagships only, title = the finding, Tue–Thu morning US time. Never ask for votes |
| Reddit (r/LocalLLaMA, r/MachineLearning, r/LLMDevs) | Niche depth | Post only when the piece has code or numbers; follow each sub's self-promo rules |
| Newsletter + RSS | The audience you own | Subscribe CTA on every post; weekly send |
| GitHub | Credibility | Every tested post links a repo or gist with the reproduction |
| Instagram | Low fit for this audience | Keep enabled, lowest priority |

Set `NEXT_PUBLIC_TWITTER_URL` / `NEXT_PUBLIC_LINKEDIN_URL` once the accounts exist so the site
links back (see `.env.example`). Set `NEWSLETTER_POSTAL_ADDRESS` so the outbox can send.

## 30 / 60 / 90

- **Day 30:** 4 flagships live, X + LinkedIn accounts linked, newsletter sending weekly, first HN
  submission. Topic hubs start lighting up as verified writing lands.
- **Day 60:** 8 flagships, one `model_note` shipped within 24 h of a major release, one Reddit post
  with a reproduction repo.
- **Day 90:** 12 flagships. Review scorecard; double down on the one channel that drove most
  subscribers, cut the weakest.

## Scorecard (check monthly)

| Metric | Source | Day-90 target |
| --- | --- | --- |
| Verified posts shipped | `npm run post:check` / `/blog` | 12 |
| Newsletter subscribers | `/admin` subscriber queue | 300 |
| Weekly pageviews | Vercel Web Analytics | 2,000 |
| Posts with a reproduction repo | manual | ≥ 50% |
| Weeks with zero output | manual | 0 |

Targets are guesses to calibrate against, not promises; replace them with real baselines after
month one.

## What changed in code for this plan

- `npm run post:new | post:check | post:ship` (`scripts/post.ts`, logic in
  `lib/content/post-workflow.ts`): scaffold a valid human draft, lint it against the voice guide
  and provenance guard, and flip it to verified with a named reviewer in one human command.
- X added to `LAUNCH_PLATFORMS`: thread drafts are now copy-ready in `/admin`. Publishing stays
  manual.
