# Recon: Latent Space reader loop

Date: 2026-12-23. Target: latent.space (custom site, no longer Substack). Slice: core reader loop
(land, read, browse archive, subscribe). Public pages only, read by hand via gstack browse. No code,
network calls, copy, logos or colours taken. Reference screenshots live in `replica/screens/`
(gitignored, never shipped).

## Sources

| source | url |
| --- | --- |
| home | https://www.latent.space/ |
| archive | https://www.latent.space/archive |
| article | https://latent.space/p/openai-agentic-modes/ |
| about | https://www.latent.space/about |

## Screens

| ID | screen | route | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Home | / | land, pick something | lead story, daily briefing list, subscribe hero, latest analysis, podcast list, wiki teaser, "from the archive" best-of, footer | filled, 390 + 1440 |
| S02 | Subscribe modal | overlay | capture email, pick newsletters | email field, newsletter checkboxes, samples | filled |
| S03 | Archive | /archive | find any post | year highlights carousel, search box, type/year/access filters, list, pagination (1196 posts, 50 pages) | filled |
| S04 | Article | /p/:slug | read | back-to-section, byline link, share X/HN/Reddit/LinkedIn, TOC from h2s, embedded posts, end subscribe CTA, most popular (30 days / all time tabs), best-of + archive links | filled, 390 + 1440 |
| S05 | About | /about | trust, orient | mission, three ways in, team, history, start here, social | filled |

Global: Cmd-K search, appearance select (light/dark/system), subscribe button in header, RSS.

## Flows

```
F01 Reader lands and reads
    S01 -> S04 -> (most popular) S04
    happy path: 1 click to an article
F02 Reader finds an old post
    S01 -> S03 -> search or filter -> S04
F03 Reader subscribes
    S04 end CTA or S01 hero -> S02 -> confirmed
F04 Reader shares
    S04 share row -> X / HN / Reddit / LinkedIn
```

## Data model (inferred)

Post: slug, type (article | news | podcast | video | community), title, dek, date, read/listen
minutes, author, access (public | paid), headings (for TOC). Popularity ranking over 30 days and
all time (evidence: "Most popular" tabs; source of signal unknown, confidence low).

## Out of scope

Podcast/YouTube catalogue, people wiki, paid membership, conference/sponsor promos, multiple
newsletters, consent banner. See `skip` rows in `features.csv`.

## Size

S for the reader-loop gaps: 5 screens, 4 flows, no new tables. Hard part: a "popular" signal
without likes or tracked reads. Engineerious answers with an explicit `featured` frontmatter flag,
not invented popularity.
