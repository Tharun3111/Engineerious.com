# Design System

The values live in `app/globals.css`. If this file disagrees with it, this file is wrong. Read on 2026-12-29.

## Principles
- Clean, consistent, accessible. Reuse components before creating new ones.
- Calm and neutral: white cards on a pale page, and one indigo accent.
- Indigo marks something you can act on, or something you have chosen. Nothing else.
- Every text colour meets WCAG AA contrast in both themes. `tests/palette.test.ts` checks this.
- Light, dark, or the system's choice. The dark values appear twice in the CSS and must match.

## Colors

| Role | Token | Light | Dark |
|---|---|---|---|
| Primary | `--accent` | `#4f46e5` | `#a5b4fc` |
| Primary, hover | `--accent-strong` | `#4338ca` | `#c7d2fe` |
| Primary, pale | `--accent-tint` | `#eef2ff` | `#272b5c` |
| Text on primary | `--accent-fg` | `#ffffff` | `#0b1120` |
| Background | `--bg` | `#f8fafc` | `#0b1120` |
| Surface | `--surface` | `#ffffff` | `#111827` |
| Surface, second | `--surface-2` | `#f1f5f9` | `#1e293b` |
| Text | `--fg` | `#0f172a` | `#f1f5f9` |
| Muted text | `--muted` | `#475569` | `#cbd5e1` |
| Lines | `--rule` | `#e2e8f0` | `#334155` |
| Lines, stronger | `--rule-strong` | `#cbd5e1` | `#475569` |
| Input border | `--border-input` | `#64748b` | `#7c8aa0` |
| Header | `--bind` | `#111827` | `#111827` |
| Success | `--positive` | `#166534` | `#5eead4` |
| Success, pale | `--positive-tint` | `#dcfce7` | `#134e4a` |
| Error | `--alarm` | `#b91c1c` | `#fca5a5` |
| A worse number | `--negative` | `#b91c1c` | `#fca5a5` |

There is no warning colour.

Topic colours appear only in tags, dots, thin bars and date outlines, never behind a card or page:

| Topic | Token | Light | Dark |
|---|---|---|---|
| Models | `--topic-models` | `#1d4ed8` | `#93c5fd` |
| Agents | `--topic-agents` | `#7e22ce` | `#d8b4fe` |
| Developer tools | `--topic-tools` | `#0f766e` | `#5eead4` |
| Research | `--topic-research` | `#c2410c` | `#fdba74` |
| Business | `--topic-business` | `#3f6212` | `#bef264` |
| Policy and law | `--topic-policy` | `#be123c` | `#fda4af` |
| Safety and security | `--topic-security` | `#854d0e` | `#fde047` |
| Chips and hardware | `--topic-hardware` | `#475569` | `#cbd5e1` |
| No topic | `--topic-plain` | `#64748b` | `#94a3b8` |

`TOPIC_COLOURS` in `lib/share-card.tsx` repeats the light ones for share pictures. Change both.

## Typography
- Font: Instrument Sans for everything, served from the site. The system's own monospace font, for code only.
- Sizes: 14, 16, 18, 21, 24, 30, 36, 48, 60 and 72px. No others on public pages.
- Headings: weight 640, letter spacing -0.026em (`.font-display`). Page titles are 30px on a phone and 48px from
  640px wide. Long titles are 24px and 36px.
- Body: 16px, line height 1.6. Lines stay near 80 characters (`max-w-[58ch]`).
- Numbers that line up in lists use tabular figures.

## Spacing & radius
- Base spacing unit: 4px, from Tailwind's default scale
- Page width: up to 1280px, with 16px at each side on a phone and 32px from 640px wide
- Card radius: 10px
- Button radius: 8px, and the same for inputs
- Smallest button height: 44px
- Motion: 120, 180 or 240ms. Hover and changes only, nothing on scroll. Movement is reduced when the reader's device asks for it.

## Components

| Need | Use |
|---|---|
| Button | `.btn` with `.btn-primary`, `.btn-secondary`, `.btn-ghost`, or `.btn-light` on the dark header. `.btn-sm` has smaller text. There is no danger button. |
| Input, select | `.field` |
| Checkbox, radio | The browser's own |
| Card | `.card`, with `.card-hover` when all of it is a link |
| Filter | `.chip` inside `.chips` |
| Choice where one is always on | `.switch` |
| Topic | `.topic-tag`, `.topic-dot`, with `data-topic` on the element or its parent |
| Page heading | `PageHead`. Filters go in its `foot`. |
| News list | `.story-grid` and `StoryCard`. Fill it with 1 + a multiple of 6, or a multiple of 6 with no lead story. |
| Ranked list | `Podium` for the first three, then `.index` |
| One day | `DaySheet` |
| Search window | `CommandPalette`, the only dialog on public pages |
| Table | `.entry-table`; model comparison has its own |
| Message after an action | Text in place with `role="status"`. There are no toasts. |
| Empty or failed list | Text in place, with `data-feed-state` set |

## Rules
- Never invent a new color, font size, or button style. Use tokens above.
- Every interactive element needs hover, focus, and disabled states. Focus is a 3px indigo outline set for the whole
  site. Buttons at the end of a list use `aria-disabled`. The `disabled` attribute has no shared style, so
  components set it with Tailwind's `disabled:` classes.
- While something is being sent, the button says so ("Sending…").
- No arrows on links or buttons. Join facts with commas, not middle dots.
- No small label above a heading unless it says something the heading does not.
- Beside a ranked list, say what its number does not prove.
- `tests/design-rules.test.ts` checks the sizes, arrows and dots on public pages.
