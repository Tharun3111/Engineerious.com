# Architecture: reader-loop parity

Stack unchanged: Next 16 App Router, MDX on disk + Drizzle/Neon mirror, Resend, Vercel. No new
tables, no new routes. Every gap is a component or a page change.

| feature | where | how |
| --- | --- | --- |
| Archive search + type/pillar/year filters | `app/blog/page.tsx` + new `components/WritingArchive.tsx` (client) | filter the already-loaded post list in the browser; keeps `EntryTable` and `data-feed-state` |
| Lead story | `app/page.tsx` | newest featured post, else newest post, gets a lead card |
| Best of / start here | home + `/about` | new `components/FeaturedPosts.tsx`; renders nothing until a post has `featured: true` |
| `featured` signal | `lib/content/frontmatter.ts` | `featured: boolean` default false. Explicit editorial choice, no invented popularity |
| TOC | new `lib/content/toc.ts` + `components/TableOfContents.tsx` | parse `## ` lines from the body; MDX `h2` override assigns matching ids |
| Back link, byline link | `app/blog/[slug]/page.tsx` | `← Writing`, author name links `/about` |
| HN + Reddit share | `components/ShareActions.tsx` | official submit URLs (`news.ycombinator.com/submitlink`, `reddit.com/submit`) |
| Related reading + archive link | new `components/RelatedPosts.tsx` | same pillar first, then shared tags, featured breaks ties, max 3 |

Deferred: pagination (under 50 posts), dark mode (a design-system change of its own).

Riskiest parts: heading ids must match TOC ids exactly (one shared `headingId`); DB-native posts
need `featured: false` in their mapping; `frontmatter.ts` is under the 100% coverage gate.
