import { describe, expect, it } from "vitest";

import { closestRivals, compareHref, DEFAULT_QUERY, modelsHref, pickModels, rankModels, readCompared, readQuery, type ModelQuery } from "@/lib/model-choose";
import { isIndexableModel, recentChanges } from "@/lib/model-queries";
import { makeModel, rating } from "@/tests/model-fixtures";

const query = (overrides: Partial<ModelQuery> = {}): ModelQuery => ({ ...DEFAULT_QUERY, ...overrides });
const names = (list: { model: { slug: string } }[]) => list.map(({ model }) => model.slug);
const rated = (slug: string, value: number, overrides = {}) => makeModel(slug, { ratings: { overall: [rating(value)] }, ...overrides });

describe("addresses", () => {
  it("survives a round trip", () => {
    const full = query({ task: "coding", budget: "low", open: true, lab: "meta", retired: true, all: true });
    expect(modelsHref(full)).toBe("/models?task=coding&budget=low&open=1&lab=meta&retired=1&all=1");
    expect(readQuery(Object.fromEntries(new URLSearchParams(modelsHref(full).split("?")[1])))).toEqual(full);
    expect(modelsHref(query())).toBe("/models");
  });
  it("ignores values it does not know", () => {
    expect(readQuery({ task: "hacking", budget: ["low"], open: "yes", lab: "nobody", retired: "", all: ["1"] })).toEqual(query());
    expect(readQuery({})).toEqual(query());
  });
  it("names each compared model, and the need when there is one", () => {
    expect(compareHref(["a", "b.1"])).toBe("/models/compare?m=a&m=b.1");
    expect(compareHref(["a", "b"], "coding")).toBe("/models/compare?task=coding&m=a&m=b");
  });
});

describe("rankModels", () => {
  it("puts rated models first, then the newest, then by name", () => {
    const all = [makeModel("old"), makeModel("b-new", { releasedOn: "2026-05-01" }), makeModel("a-new", { releasedOn: "2026-05-01" }), makeModel("undated", { releasedOn: null }), makeModel("undated-2", { releasedOn: null }), rated("low", 1300), rated("high", 1500)];
    expect(names(rankModels(all, query()))).toEqual(["high", "low", "a-new", "b-new", "old", "undated", "undated-2"]);
  });
  it("uses the rating for the task asked about", () => {
    const all = [rated("chatty", 1500), makeModel("coder", { ratings: { coding: [rating(1500)] } })];
    expect(names(rankModels(all, query({ task: "coding" })))).toEqual(["coder", "chatty"]);
  });
  it("filters by lab, openness and retirement", () => {
    const all = [makeModel("a", { lab: "meta" }), makeModel("b", { openWeights: true }), makeModel("c", { status: "retired" })];
    expect(names(rankModels(all, query()))).toEqual(["a", "b"]);
    expect(names(rankModels(all, query({ retired: true })))).toEqual(["a", "b", "c"]);
    expect(names(rankModels(all, query({ lab: "meta" })))).toEqual(["a"]);
    expect(names(rankModels(all, query({ open: true })))).toEqual(["b"]);
  });
  it("counts a budget as a limit, and never assumes an unknown price fits", () => {
    const all = [makeModel("ten", { priceInput: 5, priceOutput: 10 }), makeModel("nine", { priceInput: 4, priceOutput: 10 }), makeModel("cheap", { priceInput: 0.1, priceOutput: 0.2 }), makeModel("unpriced", { priceInput: null, priceOutput: null })];
    expect(names(rankModels(all, query({ budget: "mid" })))).toEqual(["cheap", "nine"]);
    expect(names(rankModels(all, query({ budget: "low" })))).toEqual(["cheap"]);
    expect(rankModels(all, query())).toHaveLength(4);
  });
  it("calls a model tied only when its range reaches the leader's", () => {
    const tied = rankModels([rated("top", 1500), rated("touching", 1490), rated("apart", 1489), makeModel("unrated")], query()).map((entry) => entry.tied);
    expect(tied).toEqual([true, true, false, false]);
    expect(rankModels([makeModel("unrated")], query())[0].tied).toBe(false);
  });
});

describe("pickModels", () => {
  const picks = (...all: ReturnType<typeof makeModel>[]) => pickModels(rankModels(all, query())).map(({ title, entry }) => [title, entry.model.slug]);
  const cheap = { priceInput: 1, priceOutput: 2 };

  it("suggests nothing without a rating to go on", () => {
    expect(picks()).toEqual([]);
    expect(picks(makeModel("unrated"))).toEqual([]);
  });
  it("offers the best, the cheapest close to it, and an open one", () => {
    expect(picks(rated("top", 1500), rated("close", 1495), rated("bargain", 1492, cheap), rated("far", 1400, { priceInput: 0.1, priceOutput: 0.1 }), rated("open", 1350, { openWeights: true })))
      .toEqual([["Highest rated", "top"], ["Same league, lower price", "bargain"], ["Best open model", "open"]]);
  });
  it("does not repeat a model or offer one that costs the same", () => {
    expect(picks(rated("top", 1500, { openWeights: true }), rated("same-price", 1495))).toEqual([["Highest rated", "top"]]);
    expect(picks(rated("top", 1500), rated("open-bargain", 1495, { ...cheap, openWeights: true }))).toEqual([["Highest rated", "top"], ["Same league, lower price", "open-bargain"]]);
    expect(picks(rated("top", 1500), makeModel("open-unrated", { openWeights: true }))).toEqual([["Highest rated", "top"]]);
  });
  it("copes with missing prices", () => {
    const none = { priceInput: null, priceOutput: null };
    expect(picks(rated("top", 1500, none), rated("priced", 1495))).toEqual([["Highest rated", "top"], ["Same league, lower price", "priced"]]);
    expect(picks(rated("top", 1500, none), rated("also-unpriced", 1495, none))).toEqual([["Highest rated", "top"]]);
  });
});

describe("comparing", () => {
  const all = ["a", "b", "c", "d", "e"].map((slug) => makeModel(slug));
  it("reads models in the order given, once each, up to four", () => {
    expect(readCompared(undefined, all)).toEqual({ chosen: [], dropped: false });
    expect(readCompared("b", all).chosen.map(({ slug }) => slug)).toEqual(["b"]);
    expect(readCompared(["b", "a", "b", "nope"], all)).toMatchObject({ chosen: [{ slug: "b" }, { slug: "a" }], dropped: false });
    expect(readCompared(["a", "b", "c", "d", "nope"], all).dropped).toBe(false);
    const five = readCompared(["e", "d", "c", "b", "a"], all);
    expect([five.chosen.length, five.dropped]).toEqual([4, true]);
  });
  it("finds the nearest models from other labs", () => {
    const list = [rated("self", 1500), rated("sibling", 1500), rated("near-b", 1490, { lab: "meta" }), rated("near-a", 1510, { lab: "google" }), rated("gone", 1500, { lab: "meta", status: "retired" }), rated("far", 1200, { lab: "xai" }), makeModel("unrated", { lab: "xai" })];
    expect(closestRivals(list[0], list, 2).map(({ slug }) => slug)).toEqual(["near-a", "near-b"]);
    expect(closestRivals(makeModel("unrated"), list, 2)).toEqual([]);
  });
});

describe("lists built from the catalogue", () => {
  it("shows the newest changes first", () => {
    const a = makeModel("a", { name: "A", changes: [{ date: "2026-12-02", kind: "retired" }, { date: "2026-11-01", kind: "added" }] });
    const b = makeModel("b", { name: "B", changes: [{ date: "2026-12-02", kind: "added" }] });
    expect(recentChanges([b, a], 2).map(({ model, change }) => `${model.name} ${change.kind}`)).toEqual(["A retired", "B added"]);
    expect(recentChanges([], 5)).toEqual([]);
  });
  it("offers search engines only pages with something on them", () => {
    const none = { priceInput: null, priceOutput: null };
    expect([makeModel("priced"), rated("rated", 1500, none), makeModel("bare", none), rated("retired", 1500, { status: "retired" })].map(isIndexableModel)).toEqual([true, true, false, false]);
  });
});
