# Product Requirements

What Engineerious is and does, read from the code and `docs/` on 2026-12-29. TODO marks what the code cannot answer.

## Product
- Name: Engineerious
- One-line description: One place to understand AI: the news, models and research, explained for the work you do.
- Target user: four kinds of reader, defined in `lib/roles.ts`: engineers, tech leads, managers, and curious people with no technical background.
- Problem it solves: AI news comes from many places, repeats itself, and rarely says what it means for someone's
  job. Engineerious groups the reports on each event, explains it for each role, and links to every source.

## Core features (MVP)
1. **News** (`/news`): reports on the same event grouped into one story, with every source linked, and AI-written notes for engineers, leaders and everyone else, labelled as AI.
2. **Daily edition** (`/daily`) and **calendar** (`/calendar`): the day's main stories, picked automatically. A calendar app can subscribe.
3. **Models** (`/models`): a catalogue with prices, limits and ratings, a chooser, a comparison and a cost calculator.
4. **Papers** (`/papers`): the research papers people are voting for, with AI summaries of the abstracts.
5. **Open source** (`/open-source`): projects picked by published rules and ranked by star growth.
6. **Made for you** (`/for/<role>`, `/you`): order the news by role and topic, and save stories, with no account.
7. **Search, RSS feeds and newsletter signup.** Search runs in the reader's browser.
8. **Writing** (`/blog`): articles a named person has reviewed. No article files are in `content/blog` yet.
9. **Admin desk** (`/admin`): approve, hide, review and prepare content.

## Out of scope
Left out on purpose:
- Reader accounts. Choices stay in the browser.
- Automatic posting to social networks, and sending the newsletter without a person.
- Marking anything "verified" without a named person who checked it.
- Hosting copies of news articles or papers. The site shows a headline, a short excerpt and a link.
- Advertising, visitor profiles, and analytics beyond page views.
- Data from OpenRouter, NewsAPI.org or GNews, whose terms do not allow this use.
- `/resources`, which stays closed while it holds placeholder content.

## User stories
- As an engineer, I want to see what a release changes in the code I write, so that I know whether to act on it.
- As a tech lead, I want to compare models by task, price and limits, so that I can choose one for my team.
- As a manager, I want cost, risk and hiring news without jargon, so that I can plan.
- As a curious reader, I want plain explanations, so that I can follow AI without a technical background.
- As any reader, I want every source linked, so that I can check a claim myself.
- As a returning reader, I want to see what I missed, so that I can catch up quickly.
- As the editor, I want to hide a wrong story or explanation at once, so that a mistake does not stay up.

## Definition of done
Check these for every change. TESTING.md has the commands.
- [ ] Works on mobile and desktop (browser tests run at both sizes)
- [ ] Loading, empty, and error states handled (lists set `data-feed-state`)
- [ ] No console errors
- [ ] Tested with real data (automated tests use sample data, so check the live site after a deploy)
- [ ] Unit test coverage stays at 100%
- [ ] Passes the accessibility checks in light and dark themes
- [ ] AI-written text is labelled, and shared pages do not show the author's name

## Success metrics
From `docs/growth-plan.md`, written 2026-12-13. It calls these guesses, not promises, and it predates the wider site.

| Metric | Where to read it | Target by day 90 |
|---|---|---|
| Reviewed articles published | `/blog` | 12 |
| Newsletter subscribers | `/admin` | 300 |
| Page views a week | Vercel Web Analytics | 2,000 |
| Articles with code others can run | counted by hand | at least half |
| Weeks with nothing published | counted by hand | 0 |

- Returning readers: counted as page views of `/-/returning`. Target: TODO
- Current numbers: TODO
