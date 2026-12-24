# Fixes and angle

## Sample, stated plainly

148 Hacker News comments (HN Algolia API, read 2026-12-23) that mention Latent Space, or mention
newsletters alongside AI. One source. No star ratings. Most comments that name Latent Space are
neutral links or praise ("latent space podcast is great", https://news.ycombinator.com/item?id=47018562).
`reviews.py` keyword themes over-match: several "hype" hits are praise. The complaints below were
checked by reading each comment. **Every theme is thin.** Treat this as direction, not proof.

## What they hate (read by hand)

1. **Popups and signup nags.** "I'm so unbelievably tired of how many popups I have to deal with now
   on a daily basis. Want to see a website? Consent to GPDR, sign up for the newsletter, close the
   useless AI chatbot" — https://news.ycombinator.com/item?id=50895195. The target shows an
   analytics consent banner and a subscribe modal on first visit (recon S01/S02).
2. **Paid upsell up front.** "the upsell at the start asking to subscribe to the newsletter for
   $70 / year" — https://news.ycombinator.com/item?id=48452169 (about another AI newsletter).
3. **Newsletters that drift into ads.** "the newsletter had become filled with thinly veiled ads
   and basically stopped reporting real news" — https://news.ycombinator.com/item?id=49017097.
   The target's articles carry sponsor blocks (recon S04).
4. **Retreads and content-mill posts.** "Just more empty grist for the AI adjacent content mill" —
   https://news.ycombinator.com/item?id=47281451, about a retread post in the same genre.
5. **Too much to process.** "Just too much happening right now to process" —
   https://news.ycombinator.com/item?id=50877100.

## What they want

Credibility over volume: "The asset I most value is my credibility… in a world full of clickbait
and misinformation" — https://news.ycombinator.com/item?id=48398327.

## Fix plan

Engineerious already does most of this. None of it needs new code; it needs to stay true and be said.

| fix | status | size |
| --- | --- | --- |
| No popup, no subscribe modal, no consent banner (cookieless pageview analytics) | already true | keep |
| No ads or sponsor blocks inside posts | already true | keep |
| Provenance strip on every post (origin, sources, tested, reviewed) | already true | keep |
| Fewer, verified posts; Daily only on days with signal | in `docs/growth-plan.md` | process |
| Overload: archive search/filters + "Start here" picks | built this branch | S |

Rows added to `features.csv` with `original=no` (not scored by parity).

## Angle (recommended)

For AI engineers who are tired of popups, upsells and retread hype, Engineerious publishes fewer
posts, each with its sources, test status and reviewer on the page, and nothing in the way of
reading it. Evidence: popups/upsell/ads/retread themes above, 5 comments, 1 source (thin).
