import { beforeEach, describe, expect, it, vi } from "vitest";

import { factualContentHash } from "@/lib/daily-brief";
import { complete } from "@/lib/llm";
import { isNewsletterArtifactCurrent, prepareNewsletterArtifact, renderNewsletterEmail } from "@/lib/newsletter";
import type { Finding } from "@/lib/research";
import { reviewBlockingIssues, reviewDaily, reviewDailyBrief } from "@/lib/review";
import type { StockQuote } from "@/lib/stocks";
import { renderDigestEmail, writeDailyBrief, type WriteOutput } from "@/lib/write";
import { makeDailyBrief } from "@/tests/daily-fixtures";

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  complete: vi.fn(),
}));
const llm = vi.mocked(complete);
beforeEach(() => llm.mockReset());

const verdict = { groundingViolations: [], voiceViolations: [], overallVerdict: "ok", readsAsGenericAiContent: false };
const draft = makeDailyBrief();
const finding = (urls: string[]): Finding => ({
  title: "F", summary: "S", sourceUrls: urls, category: "model_release", novelty: "high", relevantPillar: null,
});
const everyUrl = [
  ...draft.stories.flatMap((story) => story.sourceUrls),
  ...draft.oneThingToLearn!.sourceUrls,
  ...draft.modelToKnow!.sourceUrls,
  ...draft.paperWorthKnowing!.sourceUrls,
  "https://example.com/tool",
];
const legacy: WriteOutput = {
  title: "T", dek: "D", body: "B", tldr: "", keyFacts: [], relevantTickers: [], tags: [], pillarSlug: null, emailHighlights: [],
};

describe("writeDailyBrief rejects malformed model output", () => {
  const write = () => writeDailyBrief({ findings: [finding(everyUrl)], stockQuotes: [], date: "2026-08-25" });

  it("accepts fenced JSON", async () => {
    llm.mockResolvedValueOnce("```json\n" + JSON.stringify(draft) + "\n```");
    expect((await write()).myTake).toBe("");
  });

  it.each([
    ["not json", "nope", /invalid JSON/],
    ["an array", "[]", /schema validation/],
    ["null", "null", /schema validation/],
    ["stories that are not a list", JSON.stringify({ ...draft, stories: "x" }), /schema validation/],
    ["broken stories", JSON.stringify({ ...draft, stories: [null, [], { headline: 1 }, { headline: "h", sourceUrls: "x" }, { headline: "h", sourceUrls: [1] }] }), /schema validation/],
  ])("%s", async (_name, raw, message) => {
    llm.mockResolvedValueOnce(raw);
    await expect(write()).rejects.toThrow(message);
  });
});

describe("review", () => {
  it("sends every factual module, including optional model facts", async () => {
    const checked = (["unsupported", "advice", "supported", "minor"] as const).map((verdict) => ({ part: "story 1", quote: verdict, issue: "i", verdict }));
    llm.mockResolvedValueOnce(JSON.stringify({ ...verdict, groundingViolations: undefined, checked }));
    const report = await reviewDailyBrief({
      draft: makeDailyBrief({
        modelToKnow: { ...draft.modelToKnow!, modelSize: "7B", contextWindow: null, license: "MIT" },
        toolOfTheDay: { name: "Hammer", whatItIs: "W", whenToUse: "U", sourceUrls: ["https://example.com/tool"] },
      }),
      findings: [finding(everyUrl)],
    });
    // Only what the check itself calls unsupported counts against a brief.
    expect(report).toEqual({ ...verdict, groundingViolations: [{ part: "story 1", quote: "unsupported", issue: "i" }] });
    const { prompt } = llm.mock.calls[0][0];
    expect(prompt).toContain("story 1, story 2, story 3, one thing to learn, model to know, tool of the day, paper worth knowing");
    for (const text of ["Model size: 7B", "License: MIT", "TOOL OF THE DAY", "PAPER WORTH KNOWING", "ONE THING TO LEARN"]) {
      expect(prompt).toContain(text);
    }
    expect(prompt).not.toContain("Context window:");
  });

  it("covers a legacy draft with and without facts and a diagram", async () => {
    llm.mockResolvedValue("```\n" + JSON.stringify(verdict) + "\n```");
    await reviewDaily({ draft: legacy, findings: [finding(["https://a.dev"])] });
    expect(llm.mock.calls[0][0].prompt).not.toContain("KEY FACTS");
    await reviewDaily({
      draft: { ...legacy, keyFacts: ["K"], diagram: { type: "sequence", title: "Flow", steps: [{ label: "L", detail: "D" }] } },
      findings: [],
    });
    expect(llm.mock.calls[1][0].prompt).toContain("1. L — D");
    expect(llm.mock.calls[1][0].prompt).toContain("- K");
  });

  it.each([
    ["legacy", () => reviewDaily({ draft: legacy, findings: [] })],
    ["daily", () => reviewDailyBrief({ draft, findings: [finding(everyUrl)] })],
  ] as const)("%s review rejects bad JSON and bad shapes", async (_name, run) => {
    llm.mockResolvedValueOnce("nope");
    await expect(run()).rejects.toThrow(/invalid JSON/);
    llm.mockResolvedValueOnce("{}");
    await expect(run()).rejects.toThrow(/schema validation/);
  });

  it("blocks on every kind of flag, with correct grammar", () => {
    const issue = { quote: "q", issue: "i" };
    expect(reviewBlockingIssues(null)).toEqual(["Review report is missing or invalid."]);
    expect(reviewBlockingIssues(verdict)).toEqual([]);
    expect(reviewBlockingIssues({ ...verdict, groundingViolations: [issue], voiceViolations: [issue, issue], readsAsGenericAiContent: true })).toEqual([
      "1 grounding violation remains unresolved.",
      "2 voice violations remain unresolved.",
      "The draft is still flagged as generic AI content.",
    ]);
    expect(reviewBlockingIssues({ ...verdict, groundingViolations: [issue, issue], voiceViolations: [issue] })).toEqual([
      "2 grounding violations remain unresolved.",
      "1 voice violation remains unresolved.",
    ]);
  });
});

describe("emails", () => {
  const quote = (ticker: string, percentChange: number | null, headline: string | null = null) =>
    ({ ticker, percentChange, headline }) as StockQuote;
  const input = { date: "2026-08-25", title: "<b>", dek: "D", postUrl: "https://x.dev/p", highlights: [{ title: "H", oneLiner: "O", url: "https://h.dev" }] };

  it("shows only notable moves, biggest first, escaped", () => {
    const html = renderDigestEmail({ ...input, stockQuotes: [quote("FLAT", 0.1), quote("NONE", null), quote("UP", 2, "A & B"), quote("DOWN", -5)] });
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("A &amp; B");
    expect(html.indexOf("DOWN")).toBeLessThan(html.indexOf(">UP<"));
    expect(html).not.toContain("FLAT");
    expect(renderDigestEmail({ ...input, stockQuotes: [] })).not.toContain("Notable moves");
  });

  const base = { siteUrl: "https://engineerious.com", postalAddress: "PO Box 1" };

  it("renders the brand, never the author, with and without modules", () => {
    const full = renderNewsletterEmail({
      ...base,
      brief: makeDailyBrief({ toolOfTheDay: { name: "Hammer", whatItIs: "W", whenToUse: "U", sourceUrls: ["https://example.com/tool"] } }),
    });
    expect(full).toContain("Editor's take");
    expect(full).toContain("Hammer");
    expect(full).not.toMatch(/tharun|chowdary|malepati/i);
    const bare = renderNewsletterEmail({ ...base, brief: makeDailyBrief({ oneThingToLearn: null, modelToKnow: null, paperWorthKnowing: null }) });
    expect(bare).not.toContain("One thing to learn");
  });

  it("treats a missing or altered artifact as out of date", () => {
    const artifact = prepareNewsletterArtifact({ ...base, brief: draft });
    const current = { ...base, brief: draft, subject: artifact.subject, html: artifact.html, approvedHash: artifact.approvalHash };
    expect(isNewsletterArtifactCurrent(current)).toBe(true);
    expect(isNewsletterArtifactCurrent({ ...current, html: null })).toBe(false);
    expect(isNewsletterArtifactCurrent({ ...current, html: `${artifact.html} ` })).toBe(false);
    expect(isNewsletterArtifactCurrent({ ...current, approvedHash: "other" })).toBe(false);
  });
});

it("refuses to hash an undefined field instead of silently dropping it", () => {
  expect(() => factualContentHash({ ...draft, summary: undefined as never })).toThrow(/undefined/);
});
