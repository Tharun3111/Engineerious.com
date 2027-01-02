import { describe, expect, it } from "vitest";

import { amounts, checkDraft, hasEnoughText, NOT_ENOUGH, type ReportInput } from "@/lib/explain-rules";
import { dailyBudget } from "@/lib/env";
import { makeContent } from "@/tests/explanation-fixtures";

const report = (id: number, text: string, title = "Acme releases robot model"): ReportInput => ({ id, publisher: "Outlet", title, text, publishedAt: "2026-12-24" });
const SOURCE = `Acme raised $5 billion and "will not sell data", its chief said. The model has 7B parameters and scored 91.5% in twelve tests.`;
const reports = [report(1, SOURCE), report(2, "Another outlet says the round was $9 billion.")];
const draft = (overrides: Record<string, unknown> = {}) => ({ enough: true, ...makeContent(), ...overrides });
const reason = (overrides: Record<string, unknown>) => {
  const result = checkDraft(draft(overrides), reports);
  return result.ok ? null : result.reason;
};
const pad = (text: string) => `${text} This sentence only adds length to the field.`;

describe("enough source text", () => {
  it("counts distinct text, so one wire story from two outlets is not two sources", () => {
    const wire = "x".repeat(70);
    expect(hasEnoughText([])).toBe(false);
    expect(hasEnoughText([report(1, wire), report(2, `  ${wire.toUpperCase()} `)])).toBe(false);
    expect(hasEnoughText([report(1, wire), report(2, "y".repeat(50))])).toBe(true);
    expect(hasEnoughText([report(1, "z".repeat(119))])).toBe(false);
  });
});

describe("amounts", () => {
  it.each([
    ["$5 billion, 5bn, five billion and 5B", ["5b"]],
    ["1,200 users and 1200", ["1200"]],
    ["91.5% or 91.5 percent or 91.5 per cent", ["91.5%"]],
    ["GPT-5.4.1 and v2", ["5.4.1", "2"]],
    ["dozens, hundreds, thousands, millions, billions, trillions", ["dozen", "hundred", "k", "m", "b", "t"]],
    ["half, doubled, twice, tripling", ["half", "double", "triple"]],
    ["one million, a million-token window and 1M", ["1m"]],
    ["one of a few", []],
    ["someone often weighs tenure", []],
    ["7 tn, 3-million and 4 mn", ["7t", "3m", "4m"]],
  ])("reads %j", (text, expected) => {
    expect([...amounts(text)].sort()).toEqual([...expected].sort());
  });
});

describe("checking a draft", () => {
  it("accepts supported text and tidies it", () => {
    const result = checkDraft(
      draft({
        whatHappened: pad(' Acme raised five billion dollars, and its chief says it “will not sell data.”'),
        engineers: pad("The model has 7 billion parameters and scored 91.5 percent in 12 tests."),
        tryThis: "   ", sourceIds: [1, 1],
      }),
      reports,
    );
    expect(result).toMatchObject({ ok: true, content: { tryThis: null, sourceIds: [1] } });
    expect(result.ok && result.content.whatHappened.startsWith("Acme")).toBe(true);
    expect(result.ok && "enough" in result.content).toBe(false);
    expect(checkDraft(draft({ tryThis: null }), reports).ok).toBe(true);
  });

  it.each([null, "text", {}, { ...draft(), extra: 1 }, { ...draft(), sourceIds: ["1"] }, { ...draft(), leaders: undefined }])("rejects a wrong shape: %j", (value) => {
    expect(checkDraft(value, reports)).toEqual({ ok: false, reason: "It did not match the required format." });
  });

  it("stops when the model says there is too little to go on", () => {
    expect(reason({ enough: false, whatHappened: "" })).toBe(NOT_ENOUGH);
  });

  it("holds every field to its length", () => {
    expect(reason({ whatHappened: "Too short." })).toContain('"whatHappened"');
    expect(reason({ everyone: "a ".repeat(300) })).toContain('"everyone"');
    expect(reason({ tryThis: "a ".repeat(140) })).toContain('"tryThis"');
  });

  it("allows only sources it was given, and needs at least one", () => {
    expect(reason({ sourceIds: [] })).toContain("sourceIds");
    expect(reason({ sourceIds: [1, 99] })).toContain("sourceIds");
  });

  it.each([
    "See https://evil.example for details about this story.", "Visit www.evil.example for details about this story.", "This has <b>markup</b> inside the text, which is not allowed.",
    "Read [this](x) for much more detail about the story.", "This is **very** important news for the whole industry.",
  ])("rejects links and markup: %s", (text) => {
    expect(reason({ whyItMatters: text })).toContain("plain text");
  });

  it.each(["I think this is a big step for the industry.", "We’re sure this will change how people work.", "In my view this will change how people work.", "Our reading is that this changes how people work."])(
    "never speaks as the site: %s", (text) => expect(reason({ whyItMatters: text })).toContain("first person"),
  );

  it.each(["The feed text does not say which tasks the agents handle or who checks them.", "The provided reports give no price, so wait before planning around it.", "According to the source text, the change arrives for everyone this week."])(
    "never mentions the text it was given: %s", (text) => expect(reason({ whyItMatters: text })).toContain("given text"),
  );

  it("may still talk about reports and about providing text", () => {
    for (const text of ["According to several news reports, the change reaches every paying customer.", "The model provided text answers faster than the version before it did."]) expect(reason({ whyItMatters: text })).toBeNull();
  });

  it("does not mistake a country or a chip for a first person", () => {
    expect(reason({ whyItMatters: "US firms and AI labs may change how they hire people." })).toBeNull();
  });

  it.each(["This claim was fact-checked before it was published here.", "These results were independently verified by the site.", "This text was human reviewed before publishing."])(
    "never claims a check that did not happen: %s", (text) => expect(reason({ whyItMatters: text })).toContain("checked or tested"),
  );

  it("rejects amounts from nowhere, or from a report it does not cite", () => {
    expect(reason({ whyItMatters: "The deal could be worth $6 billion to the company." })).toContain("6b");
    expect(reason({ whyItMatters: "The deal could be worth $9 billion to the company." })).toContain("9b");
    expect(reason({ whyItMatters: "The deal could be worth $9 billion to the company.", sourceIds: [1, 2] })).toBeNull();
    expect(reason({ whyItMatters: "Millions of people could lose their jobs because of it." })).toContain("m");
  });

  it("rejects altered quotations but leaves apostrophes alone", () => {
    expect(reason({ whyItMatters: 'The chief said it "will always sell data" to anyone who asks.' })).toContain("will always sell data");
    expect(reason({ whyItMatters: "The chief called it 'a new dawn' for robots in warehouses." })).toContain("a new dawn");
    expect(reason({ whyItMatters: "Acme's rivals' plans don't change, and Acme's chief said 'will not sell data'." })).toBeNull();
  });

  it("rejects a long copied run even with different punctuation", () => {
    const text = "Engineers at the lab spent three years teaching machines to fold laundry in ordinary homes without any help";
    const source = [report(1, text)];
    expect(checkDraft(draft({ whatHappened: `${text.replace(" spent", ", spent")}.` }), source)).toMatchObject({ ok: false, reason: expect.stringContaining("copies") });
    expect(checkDraft(draft({ whatHappened: "Engineers at the lab spent three years on robots that fold laundry." }), source).ok).toBe(true);
  });
});

describe("daily budget", () => {
  it.each([[undefined, 0.05], ["", 0.05], ["  ", 0.05], ["abc", 0.05], ["-1", 0.05], ["Infinity", 0.05], ["0", 0], ["0.02", 0.02], ["2.25", 0.05]])("reads %j as %d", (value, expected) => {
    expect(dailyBudget(value)).toBe(expected);
  });
});
