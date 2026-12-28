import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Shortlists } from "@/components/Shortlists";
import { makePaper, makeRepo } from "@/tests/listing-fixtures";
import { makeModel, rating } from "@/tests/model-fixtures";

const NOW = new Date("2026-12-25T12:00:00Z");
const none = { models: [], papers: [], repos: [], now: NOW };
const show = (lists: Partial<Parameters<typeof Shortlists>[0]>) => renderToStaticMarkup(<Shortlists {...none} {...lists} />).replace(/<!-- -->/g, "");

describe("the lists on the home page", () => {
  it("name the top of each, with one fact", () => {
    const page = show({
      models: [makeModel("top", { name: "Top 9", ratings: { overall: [rating(1500)] } }), makeModel("free", { name: "Free 1", openWeights: true, priceInput: null, priceOutput: null, ratings: { overall: [rating(1300)] } })],
      papers: [makePaper("2612.00001", { votes: 9 }), makePaper("2612.00002", { votes: 1 })],
      repos: [makeRepo(7, { name: "acme/tool", stars: 1234 })],
    });
    for (const text of ['href="/models/top"', "Highest rated, $", "Best open model, no list price", 'href="/papers/2612.00001"', ">9 votes<", ">1 vote<", 'href="/open-source#project-7"', ">tool<", "1,234 stars"]) expect(page, text).toContain(text);
  });

  it("leave out a list with nothing in it, and the whole section when all are empty", () => {
    const page = show({ papers: [makePaper("2612.00001")] });
    expect(page.match(/<h3/g)).toHaveLength(1);
    expect(show({})).toBe("");
  });
});
