# Agent Instructions

Read PRODUCT-REQUIREMENTS.md, ARCHITECTURE.md, and DESIGN-SYSTEM.md before writing code. CLAUDE.md has the detailed
rules for each part of the site. Open these when the task touches them: DATABASE-SCHEMA.md, API-DOCUMENTATION.md,
TESTING.md, SECURITY.md, DEPLOYMENT.md. If one of them disagrees with the code, the code is right: fix the document.

## Commands
- Install: `npm ci` (Node.js 24)
- Dev: `npm run dev`, then open <http://localhost:3000>. Use `localhost`, not `127.0.0.1`.
- Test: `npm test`. One file: `npx vitest run tests/<file>`.
- Test with the 100% coverage check: `npm run test:coverage` (needs `TEST_DATABASE_URL`, see TESTING.md)
- Browser tests: `npm run test:e2e`
- Lint and types: `npm run lint` and `npm run typecheck`
- Build: `npm run build`

Do not run a build and `npm run typecheck` at the same time: both write to `.next`.

## How to work
- Make the smallest change that solves the task. Do not refactor unrelated code.
- Reuse existing components, styles, and patterns. Check before creating new ones.
- Match the existing folder structure and naming.
- Run tests and the build after changes. Report what you ran.
- If a requirement is unclear, ask instead of guessing.
- When you change a table, route, colour, command or setting, update the document that describes it.

## Do not touch
- .env files and secrets
- Database migrations already applied
- Auth logic unless the task is about auth
- Anything in the out-of-scope list in PRODUCT-REQUIREMENTS.md
- `draft: false` and `authenticityStatus: verified` on articles. Only a person sets these.

## Definition of done
See PRODUCT-REQUIREMENTS.md. No console errors, states handled, tests passing.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
