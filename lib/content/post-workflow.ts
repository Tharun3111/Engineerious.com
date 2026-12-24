import matter from "gray-matter";

import {
  findFabricatedExperienceClaims,
  parseFrontmatter,
  type Frontmatter,
} from "@/lib/content/frontmatter";
import { PILLAR_SLUGS, type PillarSlug } from "@/lib/pillars";

/**
 * Pure logic behind `npm run post:*` (scripts/post.ts). A solo writer's bottleneck
 * is the distance between "I have a finding" and "it is live and shared" — this
 * module shortens it without weakening the provenance contract in frontmatter.ts:
 * scaffolds are `origin: human` + `pending`, and only an explicit, named human
 * `ship` sets `verified`.
 */

export type PostFormat = Frontmatter["format"];

export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  if (!slug) throw new Error(`Cannot derive a slug from title "${title}".`);
  return slug;
}

export function isPillarSlug(value: string): value is PillarSlug {
  return (PILLAR_SLUGS as readonly string[]).includes(value);
}

const BODY_TEMPLATES: Record<PostFormat, string> = {
  article: `<!-- Lead with the finding. One sentence a reader could repeat to a colleague. -->

## What happened

<!-- The concrete setup: versions, sizes, numbers. Bold the one number that matters. -->

## Why it breaks

<!-- The mechanism. Show the code, config, or trace — not a description of it. -->

## What fixed it

<!-- The change, and the measured before/after. -->

## What did not work

<!-- The part people quote. Name the dead ends exactly. -->
`,
  field_note: `<!-- One observation from real work, 300-600 words. Finding first. -->

## The observation

## The evidence

## What I'd do differently
`,
  model_note: `<!-- A model/tool release read through an engineering lens. Cite the primary source. -->

## What shipped

<!-- Link the primary source. Versions, limits, pricing — only what the source states. -->

## What changes for builders

## What the announcement does not say
`,
};

export type ScaffoldInput = {
  title: string;
  pillar: PillarSlug;
  format: PostFormat;
  date: Date;
  dek?: string;
};

export function scaffoldPost(input: ScaffoldInput): string {
  const data = {
    title: input.title,
    dek: input.dek ?? "TODO: one line — the finding, not the topic.",
    pillar: input.pillar,
    // Author's local calendar day, not UTC — an evening draft must not be dated tomorrow.
    date: [
      input.date.getFullYear(),
      String(input.date.getMonth() + 1).padStart(2, "0"),
      String(input.date.getDate()).padStart(2, "0"),
    ].join("-"),
    tags: [],
    teaches: [],
    notCovered: [],
    draft: true,
    format: input.format,
    origin: "human",
    sourceStatus: "primary",
    testedStatus: "not_tested",
    authenticityStatus: "pending",
  };
  return matter.stringify(BODY_TEMPLATES[input.format], data);
}

export type PostCheck = {
  errors: string[];
  warnings: string[];
  words: number;
  bolds: number;
};

const WORD_FLOOR: Record<PostFormat, number> = { article: 600, field_note: 250, model_note: 300 };

/** Phrases docs/voice-guide.md bans outright. Kept narrow on purpose. */
const HEDGES = /\b(perhaps|it seems|arguably|dive deep|deep dive|leverage|synergy|low-hanging fruit|let's dive in|game-changer)\b/gi;

export function checkPost(raw: string, sourceName: string): PostCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { data, content } = matter(raw);

  let fm: Frontmatter | undefined;
  try {
    fm = parseFrontmatter(data, sourceName);
  } catch (error) {
    errors.push((error as Error).message);
  }

  const prose = content.replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "");
  const words = prose.trim() ? prose.trim().split(/\s+/).length : 0;
  const bolds = (prose.match(/\*\*[^*]+\*\*/g) ?? []).length;

  if (fm) {
    for (const claim of findFabricatedExperienceClaims(fm, content)) {
      errors.push(`ai_generated post claims first-hand work — ${claim}`);
    }
    if (/^TODO\b/i.test(fm.dek)) errors.push("dek is still the TODO placeholder.");
    if (words < WORD_FLOOR[fm.format]) {
      warnings.push(`${words} words — under the ${WORD_FLOOR[fm.format]}-word floor for ${fm.format}.`);
    }
    if (fm.teaches.length === 0) warnings.push("teaches is empty — readers skim it to decide to stay.");
  }
  if (/<!--[\s\S]*?-->/.test(content)) warnings.push("template comments still present.");
  if (bolds < 2 || bolds > 4) warnings.push(`${bolds} bolded phrases — voice guide wants 2-4.`);
  const hedges = [...new Set((prose.match(HEDGES) ?? []).map((h) => h.toLowerCase()))];
  if (hedges.length > 0) warnings.push(`banned phrasing: ${hedges.join(", ")}.`);

  return { errors, warnings, words, bolds };
}

/**
 * The single human act that makes a post public. Refuses anything `checkPost`
 * reports as an error, so a fabricated claim or a placeholder dek cannot ship.
 */
export function shipPost(raw: string, sourceName: string, reviewedBy: string, now: Date): string {
  const name = reviewedBy.trim();
  if (!name) throw new Error("ship requires a named human reviewer (--by).");
  const result = checkPost(raw, sourceName);
  if (result.errors.length > 0) {
    throw new Error(`${sourceName} cannot ship:\n- ${result.errors.join("\n- ")}`);
  }
  const { data, content } = matter(raw);
  const next = {
    ...data,
    draft: false,
    authenticityStatus: "verified",
    reviewedBy: name,
    reviewedAt: now.toISOString(),
  };
  return matter.stringify(content, next);
}
