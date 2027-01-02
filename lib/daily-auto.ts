import { parseGeneratedDailyBrief, type DailyBriefDraft, type GeneratedDailyBrief } from "@/lib/daily-brief";
import { findFault, normalise } from "@/lib/explain-rules";
import { MODULE_PARTS, storyPart, type DailyReviewReport } from "@/lib/review";

/**
 * Nobody reads an automatic Daily Brief before it publishes, so this decides what may
 * go out. A part that fails is left out; a brief with too little left is held for a
 * person, and the day keeps its automatic edition.
 */
const MIN_STORIES = 3;

/** What each gathered page said, by its address. */
export type SourceTexts = ReadonlyMap<string, readonly string[]>;
export type AutomaticBrief = { ok: true; brief: GeneratedDailyBrief; dropped: number } | { ok: false; reason: string };

type Section = { sourceUrls: string[] };

/** Fields a reader never sees as text. */
const NOT_PROSE = new Set(["id", "category"]);
const prose = (section: object) =>
  Object.entries(section).flatMap(([key, value]) => (typeof value === "string" && !NOT_PROSE.has(key) ? [value] : []));

/**
 * The writer saw a summary of each page, so it cannot know what the page leaves out, and
 * readers never see "the supplied reporting".
 */
const ABOUT_INPUTS = /\b(?:supplied|provided|the (?:sources?|findings?|finding's|summary))\b/i;

/** True when every piece of a quotation is in these texts. Reviewers shorten with "...". */
function contains(texts: readonly string[], quote: string): boolean {
  const own = normalise(texts.join(" "));
  return normalise(quote)
    .split("...")
    .map((piece) => piece.replace(/^["'\s]+|["'\s]+$/g, ""))
    .every((piece) => own.includes(piece));
}

const sound = (texts: readonly string[], pages: readonly string[]) => !texts.some((text) => ABOUT_INPUTS.test(text)) && findFault(texts, pages) === null;

export function automaticBrief(draft: DailyBriefDraft, sources: SourceTexts, review: DailyReviewReport): AutomaticBrief {
  const head = [draft.title, draft.summary];
  /** Only asked about sections whose every address is known. */
  const cited = (section: Section) => section.sourceUrls.flatMap((url) => sources.get(url)!);
  /** A claim is often repeated, so a flag counts against the part it names and any other that says the same. */
  const flagged = (names: readonly string[], texts: readonly string[]) =>
    review.groundingViolations.some(({ part, quote }) => names.includes(part.trim().toLowerCase()) || contains(texts, quote));
  const passes = (section: Section, name: string) =>
    section.sourceUrls.every((url) => sources.has(url)) && !flagged([name], prose(section)) && sound(prose(section), cited(section));
  const keep = <K extends keyof typeof MODULE_PARTS>(key: K) => {
    const section = draft[key];
    return section && passes(section, MODULE_PARTS[key]) ? section : null;
  };

  const stories = draft.stories.filter((story, index) => passes(story, storyPart(index)));
  if (stories.length < MIN_STORIES) {
    return { ok: false, reason: `Only ${stories.length} of ${draft.stories.length} stories passed the checks. At least ${MIN_STORIES} are needed.` };
  }
  const kept = {
    oneThingToLearn: keep("oneThingToLearn"),
    modelToKnow: keep("modelToKnow"),
    toolOfTheDay: keep("toolOfTheDay"),
    paperWorthKnowing: keep("paperWorthKnowing"),
  };
  const modules = Object.keys(MODULE_PARTS) as (keyof typeof MODULE_PARTS)[];
  const dropped = draft.stories.length - stories.length + modules.filter((key) => draft[key] && !kept[key]).length;

  // The title and summary may be about a part that was left out, so they go with it.
  const headPasses = dropped === 0 && !flagged(["title", "summary"], head) && sound(head, stories.flatMap(cited));
  const brief = parseGeneratedDailyBrief({
    ...draft,
    ...kept,
    ...(headPasses ? {} : { title: stories[0].headline, summary: `Also: ${stories.slice(1, 4).map(({ headline }) => headline).join("; ")}.` }),
    stories,
    myTake: "",
  });
  return { ok: true, brief, dropped };
}
