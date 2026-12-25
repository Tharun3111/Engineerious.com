import { z } from "zod";

import type { PaperSummary } from "@/db/schema";
import { findFault, normalise, NOT_ENOUGH } from "@/lib/explain-rules";

/**
 * Paper summaries publish without a person reading them, like story explanations, so
 * they pass the same checks. The only source is the abstract the authors wrote.
 */
export const paperDraftSchema = z
  .object({
    enough: z.boolean().describe("False when the abstract says too little to summarise."),
    inShort: z.string(),
    problem: z.string(),
    approach: z.string(),
    found: z.string(),
    meaning: z.string(),
    caution: z.string().nullable(),
    terms: z.array(z.object({ term: z.string(), meaning: z.string() }).strict()),
  })
  .strict();

const LENGTHS = {
  inShort: [40, 260],
  problem: [40, 420],
  approach: [40, 480],
  found: [40, 480],
  meaning: [40, 420],
} as const;
const CAUTION_MAX = 320;
const MAX_TERMS = 4;
const TERM_MAX = 60;
const TERM_MEANING = [15, 220] as const;

export type PaperText = { title: string; abstract: string };
export type PaperCheck = { ok: true; summary: PaperSummary } | { ok: false; reason: string };

const outside = (text: string, [min, max]: readonly [number, number]) => text.length < min || text.length > max;

/** Accepts a draft only if every claim that can be checked mechanically is in the abstract. */
export function checkPaperDraft(value: unknown, paper: PaperText): PaperCheck {
  const parsed = paperDraftSchema.safeParse(value);
  if (!parsed.success) return { ok: false, reason: "It did not match the required format." };
  const { enough, ...draft } = parsed.data;
  if (!enough) return { ok: false, reason: NOT_ENOUGH };

  const summary: PaperSummary = {
    ...draft,
    caution: draft.caution?.trim() || null,
    terms: draft.terms.map(({ term, meaning }) => ({ term: term.trim(), meaning: meaning.trim() })),
  };
  for (const key of Object.keys(LENGTHS) as (keyof typeof LENGTHS)[]) {
    summary[key] = draft[key].trim();
    if (outside(summary[key], LENGTHS[key])) return { ok: false, reason: `"${key}" must be ${LENGTHS[key].join(" to ")} characters.` };
  }
  if ((summary.caution?.length ?? 0) > CAUTION_MAX) return { ok: false, reason: `"caution" must be at most ${CAUTION_MAX} characters.` };

  if (summary.terms.length > MAX_TERMS) return { ok: false, reason: `Define at most ${MAX_TERMS} terms.` };
  const source = normalise(`${paper.title}\n${paper.abstract}`);
  for (const { term, meaning } of summary.terms) {
    if (outside(term, [2, TERM_MAX]) || outside(meaning, TERM_MEANING)) return { ok: false, reason: `Keep each definition to ${TERM_MEANING.join(" to ")} characters.` };
    if (!source.includes(normalise(term))) return { ok: false, reason: `"${term}" is not a term from the abstract.` };
  }

  const { inShort, problem, approach, found, meaning, caution, terms } = summary;
  const texts = [inShort, problem, approach, found, meaning, ...(caution ? [caution] : []), ...terms.flatMap((entry) => [entry.term, entry.meaning])];
  const fault = findFault(texts, [paper.title, paper.abstract]);
  return fault ? { ok: false, reason: fault } : { ok: true, summary };
}
