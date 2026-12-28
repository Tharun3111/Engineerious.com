import { describe, expect, it } from "vitest";

import { cheaperModels, costOf, EXAMPLES, FIELDS, fits, formatBill, pricedModels, readAmount, type Usage } from "@/lib/model-cost";
import type { ModelView } from "@/lib/models";
import { makeModel, rating } from "@/tests/model-fixtures";

const usage: Usage = { requests: 1_000, input: 2_000, output: 500, cached: 50, days: 30 };
const rated = (slug: string, value: number, change: Partial<ModelView> = {}) => makeModel(slug, { ratings: { overall: [rating(value)] }, ...change });
const costing = (share: number) => ({ priceInput: 2 * share, priceOutput: 10 * share });
const cheaper = (work: Usage, chosen: string, ...models: ModelView[]) => {
  const all = pricedModels(models);
  return cheaperModels(all, all.find(({ slug }) => slug === chosen)!, work, "overall").map(({ model, lower }) => `${model.slug}${lower ? " (lower)" : ""}`);
};

describe("readAmount", () => {
  const field = { min: 1, max: 1_000 };
  it.each([["1", 1], ["1,000", 1_000], [" 5 0 ", 50], ["0", null], ["1001", null], ["", null], ["2.5", null], ["-3", null], ["1e2", null], ["ten", null]])(
    "reads %j as %s", (text, expected) => expect(readAmount(text, field)).toBe(expected));

  it("accepts every number in the examples", () => {
    for (const example of EXAMPLES) for (const field of FIELDS) expect(readAmount(String(example.usage[field.key]), field)).toBe(example.usage[field.key]);
  });
});

describe("pricedModels", () => {
  it("lists models on sale at a known price, best rated first, with only what the page needs", () => {
    const listed = pricedModels([
      rated("b", 1400, { status: "preview", priceCached: 0.2 }), rated("a", 1500), rated("old", 1600, { status: "retired" }),
      rated("no-input", 1600, { priceInput: null }), rated("no-output", 1600, { priceOutput: null }), makeModel("unrated"),
    ]);
    expect(listed.map(({ slug }) => slug)).toEqual(["a", "b", "unrated"]);
    expect(listed[1]).toMatchObject({ preview: true, priceCached: 0.2, scores: { overall: { rating: 1400, lower: 1395, upper: 1405 } } });
    expect(listed[2]).toMatchObject({ preview: false, scores: {} });
    expect(listed[0]).not.toHaveProperty("changes");
    expect(listed[0].scores.overall).not.toHaveProperty("votes");
  });
});

describe("costOf", () => {
  it("charges cached input at its own price", () => {
    const cost = costOf({ priceInput: 2, priceOutput: 10, priceCached: 0.2 }, usage);
    expect(cost.fresh).toBeCloseTo(60);
    expect(cost.cached).toBeCloseTo(6);
    expect(cost.output).toBeCloseTo(150);
    expect(cost.month).toBeCloseTo(216);
    expect(cost.day).toBeCloseTo(7.2);
    expect(cost.request).toBeCloseTo(0.0072);
    expect(cost.year).toBeCloseTo(2_592);
    expect(cost.saved).toBeCloseTo(54);
  });

  it("charges cached input in full when the lab lists no cached price", () => {
    expect(costOf({ priceInput: 2, priceOutput: 10, priceCached: null }, usage)).toMatchObject({ month: 270, saved: 0 });
  });
});

describe("fits", () => {
  it.each([[200, 100, 300, 100, true], [201, 100, 300, 100, false], [100, 101, 300, 100, false], [100, 200, 300, null, true]])(
    "%i in and %i out, in a model of %i and %s: %s",
    (input, output, contextTokens, outputTokens, expected) => expect(fits({ contextTokens, outputTokens }, { input, output })).toBe(expected));
});

describe("cheaperModels", () => {
  it("offers the three cheapest rated about as highly, cheapest first", () => {
    expect(cheaper(usage, "top", rated("top", 1500), rated("half", 1495, costing(0.5)), rated("fifth", 1492, costing(0.2)), rated("third", 1510, costing(0.3)),
      rated("most", 1500, costing(0.9)), rated("dearer", 1520, costing(2)), rated("same", 1500))).toEqual(["fifth", "third", "half"]);
  });

  it("puts the better rated first when two cost the same", () => {
    expect(cheaper(usage, "top", rated("top", 1500), rated("a", 1493, costing(0.5)), rated("b", 1499, costing(0.5)))).toEqual(["b", "a"]);
  });

  it("offers one lower rated model only when it costs a quarter or less and nothing as good does", () => {
    const models = [rated("top", 1500), rated("half", 1495, costing(0.5)), rated("lower", 1450, costing(0.25)), rated("lowest", 1300, costing(0.1)), rated("not-enough", 1480, costing(0.3))];
    expect(cheaper(usage, "top", ...models)).toEqual(["lower (lower)", "half"]);
    expect(cheaper(usage, "top", ...models, rated("bargain", 1500, costing(0.2)))).toEqual(["bargain", "half"]);
  });

  it("leaves out models that cannot take the request or have no rating for the task", () => {
    expect(cheaper(usage, "top", rated("top", 1500), rated("small", 1500, { ...costing(0.1), contextTokens: 2_000 }), makeModel("unrated", costing(0.1)))).toEqual([]);
  });

  it("offers nothing when the chosen model is not rated", () => {
    expect(cheaper(usage, "unrated", makeModel("unrated"), rated("cheap", 1500, costing(0.1)))).toEqual([]);
  });
});

describe("formatBill", () => {
  it.each([[0, "$0"], [0.00042, "$0.00042"], [0.0072, "$0.0072"], [0.5, "$0.50"], [0.999, "$1.00"], [12.5, "$12.50"], [100, "$100"], [10_224.4, "$10,224"]])(
    "%d is %s", (dollars, expected) => expect(formatBill(dollars)).toBe(expected));
});
