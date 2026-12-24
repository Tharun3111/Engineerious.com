# Bugs

## B01 S3 Home "Current desk" list is an invalid definition list
- steps: open `/`, run axe (wcag2a/aa) — `e2e/reader-loop.spec.ts`
- expected: no violations
- actual: `definition-list: 1 node` — a `<p>` sits beside `dt`/`dd` inside a `<dl>` group, so screen readers misannounce the list
- evidence: axe result in the reader-loop spec, desktop + mobile
- fix: detail text moved inside the `dd` (`app/page.tsx`). Pre-existing, found by the new spec. Status: fixed, uncommitted
