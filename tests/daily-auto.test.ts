import { describe, expect, it } from "vitest";

import { automaticBrief } from "@/lib/daily-auto";
import type { DailyBriefDraft } from "@/lib/daily-brief";
import { makeDailyBrief } from "@/tests/daily-fixtures";

const base = makeDailyBrief({ myTake: "" });
const extra = { ...base.stories[0], id: "story-extra", headline: "A fourth change", whatHappened: "The fourth lab shipped 7 models.", sourceUrls: ["https://example.com/fourth"] };
const four = makeDailyBrief({ myTake: "", stories: [...base.stories, extra] });
/** Every page says what the fixture says about amounts; the fourth also backs its "7". */
const pages = new Map<string, readonly string[]>([
  ...[...base.stories, base.oneThingToLearn!, base.modelToKnow!, base.paperWorthKnowing!].flatMap(({ sourceUrls }) => sourceUrls.map((url) => [url, ["Limits: 32k tokens."]] as const)),
  ["https://example.com/fourth", ["Seven models shipped."]] as const,
]);
const review = (...quotes: string[]) => ({ groundingViolations: quotes.map((quote) => ({ part: "", quote, issue: "unsupported" })), voiceViolations: [], overallVerdict: "v", readsAsGenericAiContent: false });
const run = (draft: DailyBriefDraft, quotes: string[] = [], sources: Map<string, readonly string[]> = pages) => automaticBrief(draft, sources, review(...quotes));
const passed = (result: ReturnType<typeof run>) => {
  if (!result.ok) throw new Error(result.reason);
  return result;
};

describe("publishing a Daily Brief without a person", () => {
  it("publishes a clean brief as it was written, with no editor's take", () => {
    expect(passed(run(four))).toEqual({ ok: true, brief: four, dropped: 0 });
    // Words the editor may have typed are never published as if AI wrote them, or the other way round.
    expect(passed(run({ ...four, myTake: "Mine" })).brief.myTake).toBe("");
  });

  it("does not hold a brief for its style", () => {
    const styled = { ...review(), voiceViolations: [{ quote: "x", issue: "dull" }], readsAsGenericAiContent: true };
    expect(automaticBrief(four, pages, styled).ok).toBe(true);
  });

  it("leaves out what the check flagged, and a title that may have been about it", () => {
    const { brief, dropped } = passed(run(four, ["“The fourth lab ... 7 models.”", "Separate model quality"]));
    expect(dropped).toBe(2);
    expect(brief.stories).toEqual(base.stories);
    expect(brief.oneThingToLearn).toBeNull();
    expect(brief.modelToKnow).toEqual(base.modelToKnow);
    expect([brief.title, brief.summary]).toEqual([base.stories[0].headline, `Also: ${base.stories.slice(1).map(({ headline }) => headline).join("; ")}.`]);
  });

  it.each([
    ["an amount its page does not have", { whatHappened: "It is 90% faster." }],
    ["an invented quotation", { whyItMatters: 'It was called "the best ever".' }],
    ["the first person", { forEngineers: "We like this one." }],
    ["a page nobody read", { sourceUrls: ["https://example.com/unknown"], whatHappened: "It has 7 parts." }],
  ])("leaves out a story with %s", (_name, change) => {
    const { brief, dropped } = passed(run({ ...four, stories: [...base.stories, { ...extra, ...change }] }));
    expect([dropped, brief.stories.length]).toEqual([1, 3]);
  });

  it("leaves out a module its page does not support", () => {
    expect(passed(run({ ...four, modelToKnow: { ...base.modelToKnow!, contextWindow: "900k tokens" } })).brief.modelToKnow).toBeNull();
  });

  it("replaces only a title or summary that fails", () => {
    for (const result of [run(four, [four.summary]), run({ ...four, title: "99 things happened" })]) {
      const { brief, dropped } = passed(result);
      expect([dropped, brief.title, brief.stories.length]).toEqual([0, four.stories[0].headline, 4]);
    }
  });

  it("holds the day when too little is left", () => {
    expect(run(base, ["published a primary-source announcement"])).toEqual({ ok: false, reason: "Only 2 of 3 stories passed the checks. At least 3 are needed." });
  });

  it("leaves out the part a flag names, even when its quotation is not word for word", () => {
    const flag = (part: string) => automaticBrief(four, pages, { ...review(), groundingViolations: [{ part, quote: "Words that are nowhere", issue: "i" }] });
    expect(passed(flag("Story 4")).brief.stories).toEqual(base.stories);
    expect(passed(flag("model to know")).brief.modelToKnow).toBeNull();
    expect(passed(flag("summary")).brief.title).toBe(four.stories[0].headline);
    // A flag about no part of this brief, such as a story it left out, changes nothing.
    expect(passed(flag("story 9"))).toEqual({ ok: true, brief: four, dropped: 0 });
  });

  it.each(["The source gives no price.", "No benchmark is in the supplied reporting.", "The findings do not say."])("leaves out a claim about what it was given: %s", (whyItMatters) => {
    expect(passed(run({ ...four, stories: [...base.stories, { ...extra, whyItMatters }] })).dropped).toBe(1);
  });
});

describe("a story with no readable source", () => {
  it("is never published", () => {
    expect(run(four, [], new Map()).ok).toBe(false);
  });
});
