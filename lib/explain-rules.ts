import { z } from "zod";

import type { StoryExplanationContent } from "@/db/schema";

/**
 * Explanations publish without a person reading them first, so everything here is a
 * reason to throw one away. A story with no explanation still shows its headline.
 */

/** One outlet's report as the model sees it. `text` is what the publisher put in its feed. */
export type ReportInput = { id: number; publisher: string; title: string; text: string; publishedAt: string };

/** Below this there is nothing to explain, only a headline to pad out. */
export const MIN_SOURCE_CHARS = 120;
const COPY_RUN_WORDS = 14;

/** Shape sent to the model. Lengths are stated in the prompt and enforced below. */
export const draftSchema = z
  .object({
    enough: z.boolean().describe("False when the reports say too little to explain the story."),
    whatHappened: z.string(),
    whyItMatters: z.string(),
    engineers: z.string(),
    leaders: z.string(),
    everyone: z.string(),
    tryThis: z.string().nullable(),
    sourceIds: z.array(z.number()),
  })
  .strict();
export type ExplanationDraft = z.infer<typeof draftSchema>;

const LENGTHS = {
  whatHappened: [40, 500],
  whyItMatters: [30, 420],
  engineers: [30, 420],
  leaders: [30, 420],
  everyone: [30, 420],
} as const;
const TRY_THIS_MAX = 260;

export function hasEnoughText(reports: readonly ReportInput[]): boolean {
  // The same wire text from two outlets is still one source of information.
  const texts = new Set(reports.map((report) => normalise(report.text)));
  return [...texts].reduce((total, text) => total + text.length, 0) >= MIN_SOURCE_CHARS;
}

export function normalise(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const WORD_NUMBERS: Record<string, string> = {
  two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
  fifteen: "15", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90",
};
const SCALES: Record<string, string> = {
  "%": "%", percent: "%", "per cent": "%", k: "k", thousand: "k", m: "m", mn: "m", million: "m", b: "b", bn: "b", billion: "b", t: "t", tn: "t", trillion: "t",
};
/** Amounts written without a figure. Each needs the same idea in a source. */
const LOOSE_AMOUNTS: [RegExp, string][] = [
  [/\bdozens?\b/g, "dozen"], [/\bhundreds?\b/g, "hundred"], [/\bthousands\b/g, "k"], [/\bmillions\b/g, "m"], [/\bbillions\b/g, "b"], [/\btrillions\b/g, "t"],
  [/\b(?:half|halves|halved|halving)\b/g, "half"], [/\b(?:doubles?|doubled|doubling|twice)\b/g, "double"], [/\b(?:triples?|tripled|tripling)\b/g, "triple"],
];
const FIGURE = new RegExp(
  `(?:(?<![\\d.])(\\d+(?:\\.\\d+)*)|\\b(${Object.keys(WORD_NUMBERS).join("|")})\\b)(?:[\\s-]?(%|(?:percent|per cent|thousand|million|billion|trillion|bn|mn|tn|[kmbt])\\b))?`,
  "g",
);

/** Every amount in a text in one spelling: "$5 billion", "5bn" and "five billion" are all "5b". */
export function amounts(text: string): Set<string> {
  // "One" or "a" alone is rarely an amount; "one million" and "a million-token window" are.
  const clean = normalise(text).replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/\b(?:one|an?)(?=[\s-](?:thousand|million|billion|trillion)\b)/g, "1");
  const found = new Set<string>();
  for (const [, digits, word, scale] of clean.matchAll(FIGURE)) {
    found.add(`${digits ?? WORD_NUMBERS[word]}${scale ? SCALES[scale] : ""}`);
  }
  for (const [pattern, name] of LOOSE_AMOUNTS) if (clean.match(pattern)) found.add(name);
  return found;
}

/** Text inside double quotes, or inside single quotes that are not apostrophes. */
function quotations(text: string): string[] {
  const clean = normalise(text);
  return [...clean.matchAll(/"([^"]+)"/g), ...clean.matchAll(/(?<![\w])'((?:[^']|'(?=\w))+)'(?!\w)/g)].map((match) =>
    match[1].replace(/[.,;:!?…]+$/, "").trim(),
  );
}

const words = (text: string) => normalise(text).replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);

function copiesSource(text: string, sources: readonly string[]): boolean {
  const own = words(text);
  const haystacks = sources.map((source) => ` ${words(source).join(" ")} `);
  for (let i = 0; i + COPY_RUN_WORDS <= own.length; i += 1) {
    const run = ` ${own.slice(i, i + COPY_RUN_WORDS).join(" ")} `;
    if (haystacks.some((source) => source.includes(run))) return true;
  }
  return false;
}

const FORBIDDEN: [RegExp, string][] = [
  [/https?:|www\.|[<>`]|\]\(|\*\*|^#/m, "It must be plain text with no links or formatting."],
  // Never in the editor's voice, or the publication's.
  [/\b(?:I|I['’](?:m|ve|ll|d)|[Ww]e|[Ww]e['’](?:re|ve|ll|d)|[Oo]urs?|[Mm]y)\b/, "It must not speak in the first person."],
  // Readers never see our inputs, so "the feed text does not say" means nothing to them.
  [/\b(?:the|this|these) (?:feed|source|input|supplied|provided|given) (?:text|reports?|excerpts?|summary|abstract)\b/i, "It must not mention the given text. Name the publisher or the authors instead."],
  [/\b(?:fact[- ]checked|human[- ]reviewed|independently verified|we tested)\b/i, "It must not claim to be checked or tested."],
];

/** The first reason a text cannot be published, judged against the source text it came from. */
export function findFault(texts: readonly string[], sources: readonly string[]): string | null {
  const all = texts.join("\n");
  for (const [pattern, reason] of FORBIDDEN) if (pattern.test(all)) return reason;

  const supported = amounts(sources.join("\n"));
  const invented = [...amounts(all)].filter((amount) => !supported.has(amount));
  if (invented.length > 0) return `These amounts are not in the cited reports: ${invented.join(", ")}.`;

  const haystack = normalise(sources.join("\n"));
  const misquoted = texts.flatMap(quotations).find((quote) => !haystack.includes(quote));
  if (misquoted !== undefined) return `This quotation is not in the cited reports: "${misquoted}".`;

  return texts.some((text) => copiesSource(text, sources)) ? "It copies a long passage. Use new wording." : null;
}

export type CheckResult = { ok: true; content: StoryExplanationContent } | { ok: false; reason: string };

/** Accepts a draft only if every claim that can be checked mechanically is in the reports. */
export function checkDraft(value: unknown, reports: readonly ReportInput[]): CheckResult {
  const parsed = draftSchema.safeParse(value);
  if (!parsed.success) return { ok: false, reason: "It did not match the required format." };
  const { enough, ...draft } = parsed.data;
  if (!enough) return { ok: false, reason: NOT_ENOUGH };

  const content: StoryExplanationContent = { ...draft, tryThis: draft.tryThis?.trim() || null, sourceIds: [...new Set(draft.sourceIds)] };
  for (const key of Object.keys(LENGTHS) as (keyof typeof LENGTHS)[]) {
    content[key] = draft[key].trim();
    const [min, max] = LENGTHS[key];
    if (content[key].length < min || content[key].length > max) return { ok: false, reason: `"${key}" must be ${min} to ${max} characters.` };
  }
  if ((content.tryThis?.length ?? 0) > TRY_THIS_MAX) return { ok: false, reason: `"tryThis" must be at most ${TRY_THIS_MAX} characters.` };

  const known = new Set(reports.map((report) => report.id));
  if (content.sourceIds.length === 0 || content.sourceIds.some((id) => !known.has(id))) {
    return { ok: false, reason: "sourceIds must list the ids of the reports used, and no others." };
  }

  // Judge the text against the reports it cites, not every report it was shown.
  const cited = reports.filter((report) => content.sourceIds.includes(report.id));
  const sources = cited.flatMap((report) => [report.title, report.text]);
  const { whatHappened, whyItMatters, engineers, leaders, everyone, tryThis } = content;
  const texts = [whatHappened, whyItMatters, engineers, leaders, everyone, tryThis].filter((text) => text !== null);
  const fault = findFault(texts, sources);
  if (fault) return { ok: false, reason: fault };
  return { ok: true, content };
}

/** The model's own verdict. Asking again would not add information. */
export const NOT_ENOUGH = "The reports say too little to explain.";
