## Parity: 83.1 / 100

features 98.1  (23 counted, must-haves 11 of 11 done)
layout   23.2  (4 screens compared)

## By area, weakest first
- post                          95.0  (9 features)
- home                         100.0  (5 features)
- archive                      100.0  (4 features)
- global                       100.0  (3 features)
- about                        100.0  (2 features)

## Missing, in build order
- [should] post: Post: most popular / related reading after the article, partial  (Read next by pillar/tags/picks; no popularity signal by design)

## Left out on purpose (not scored)
- Subscribe: choose between multiple newsletters: Engineerious runs one newsletter
- Podcast and YouTube episodes: their media catalogue; content not a feature
- People/org wiki: their editorial database; content not a feature
- Paid membership: not in Engineerious launch scope
- Conference/sponsor promos: their business deals
- Analytics consent banner: Engineerious uses cookieless pageview analytics; no banner needed

## Yours, not in the original (not scored)
- No popup or subscribe modal on first visit
- No ads or sponsor blocks in posts
- Provenance strip on every post

## Screens
- replica/clone-screens/S05-about-1440.png  13.3
- replica/clone-screens/S04-post-1440.png   17.8
- replica/clone-screens/S03-archive-1440.png  20.7
- replica/clone-screens/S01-home-1440.png   41.1

## Verdict (2026-12-24)

**Shippable, and ahead of the original on the reader loop.** All 11 must-haves done, feature score 98.1, no open S1/S2 (B01, an S3, fixed). Layout score stays low on purpose: Engineerious keeps its own design; the target's look is trade dress.

Done since 2026-12-23: archive pagination (20 per page, resets on filter) and light/dark/system appearance (footer select, no-flash head script per the Next.js guide, dark palette with 0 WCAG AA failures, axe clean in dark).

Only gap: "most popular" stays partial. The site has no popularity signal by design (no likes, pageview-only analytics); "Read next" ranks by pillar, tags and editorial picks instead.

Waiting on content, not code: mark real posts `featured: true` so the lead story and Start here lists appear.
