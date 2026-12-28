// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeModel, rating } from "@/tests/model-fixtures";

const m = vi.hoisted(() => ({ list: { models: [], error: null } as { models: unknown[]; error: string | null } }));
vi.mock("@/lib/model-queries", () => ({ getModels: () => Promise.resolve(m.list) }));

import CostPage, { metadata } from "@/app/models/cost/page";

const top = makeModel("top", { name: "Top 9", priceCached: 0.2, longPromptsCostMore: true, ratedOn: "2026-12-23", ratings: { overall: [rating(1500)], coding: [rating(1550)] } });
const thrifty = makeModel("thrifty", { name: "Thrifty 2", lab: "meta", status: "preview", openWeights: true, reasoning: false, priceInput: 1, priceOutput: 5, ratings: { overall: [rating(1495)] } });
const tiny = makeModel("tiny", { name: "Tiny 1", lab: "xai", priceInput: 0.1, priceOutput: 0.1, outputTokens: null, contextTokens: 3_000, reasoning: false, ratings: { overall: [rating(1400)] } });

const open = async () => render(await CostPage());
const bill = () => within(screen.getByRole("region", { name: "Your cost" }));
const cheaper = () => within(screen.getByRole("region", { name: "Cheaper models for the same work" }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const model = () => screen.getByLabelText<HTMLSelectElement>("Model");

beforeEach(() => {
  m.list = { models: [top, thrifty, tiny], error: null };
  window.location.hash = "";
});
afterEach(cleanup);

describe("cost page", () => {
  it("has its own address and share text", () => {
    expect(metadata).toMatchObject({ title: "AI model cost calculator", alternates: { canonical: "/models/cost" } });
  });

  it.each([
    [{ models: [], error: "down" }, "error", "could not load"],
    [{ models: [], error: null }, "empty", "No prices yet"],
    [{ models: [makeModel("free", { priceInput: null, priceOutput: null })], error: null }, "empty", "No prices yet"],
  ])("tells an outage from an empty list", async (list, state, words) => {
    m.list = list;
    const html = renderToStaticMarkup(await CostPage());
    expect(html).toContain(`data-feed-state="${state}"`);
    expect(html).toContain(words);
    expect(html).not.toContain("creativecommons.org");
  });

  it("answers before any script runs, and credits its sources", async () => {
    const html = renderToStaticMarkup(await CostPage());
    expect(html).toContain('data-feed-state="ok"');
    expect(html).toContain("$216");
    expect(html).toContain("creativecommons.org/licenses/by/4.0/");
    expect(html).toContain("December 23, 2026");
    m.list.models = [makeModel("unrated")];
    expect(renderToStaticMarkup(await CostPage())).toContain("Arena leaderboard dataset");
  });

  it("shows the bill, its parts and what caching saves", async () => {
    await open();
    expect(bill().getByRole("status").textContent).toBe("$216a month on Top 9");
    const text = screen.getByRole("region", { name: "Your cost" }).textContent;
    for (const part of ["A request$0.0072", "A day$7.20", "A year$2,592", "$0.20 per million tokens", "Caching takes $54.00 a month off", "can think before it answers", "more for very long prompts"]) {
      expect(text).toContain(part);
    }
    expect(screen.getByRole("button", { name: "Chat assistant" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("follows the numbers typed, and says which one is wrong", async () => {
    await open();
    type("Requests a day", "2,000");
    expect(bill().getByRole("status").textContent).toContain("$432");
    expect(screen.getByRole("button", { name: "Chat assistant" }).getAttribute("aria-pressed")).toBe("false");
    type(/already cached/, "0");
    expect(screen.queryByText("Cached input")).toBeNull();
    expect(screen.queryByText(/Caching takes/)).toBeNull();
    type("Days of use a month", "40");
    expect(screen.getByLabelText("Days of use a month").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Enter a whole number from 1 to 31.")).toBeTruthy();
    expect(bill().getByRole("status").textContent).toBe("Correct the marked number to see the cost.");
    expect(screen.queryByRole("region", { name: "Cheaper models for the same work" })).toBeNull();
    fireEvent.submit(screen.getByRole("form", { name: "Your work" }));
    expect(screen.getByLabelText<HTMLInputElement>("Days of use a month").value).toBe("40");
  });

  it("offers cheaper models and switches to one", async () => {
    await open();
    expect(cheaper().getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Tiny 1Rated lower: 1400, likely 1395 to 1405\$7\.50 a month\$209 less/),
      expect.stringMatching(/^Thrifty 2Rated about as highly, or higher: 1495, likely 1490 to 1500, preview, open\$135 a month\$81\.00 less/),
    ]);
    fireEvent.click(cheaper().getByRole("button", { name: "Use this: Thrifty 2" }));
    expect(model().value).toBe("thrifty");
    expect(screen.getByText("No cached price listed, so full price")).toBeTruthy();
    expect(screen.queryByText(/can think before/)).toBeNull();
  });

  it("explains why there is nothing cheaper to offer", async () => {
    await open();
    fireEvent.change(model(), { target: { value: "tiny" } });
    expect(cheaper().getByText(/No cheaper model .* rated as highly as Tiny 1 for everyday questions/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What is it for?"), { target: { value: "maths" } });
    expect(cheaper().getByText(/Tiny 1 is not rated for maths/)).toBeTruthy();
  });

  it("warns when a request is too big for the model", async () => {
    await open();
    fireEvent.change(model(), { target: { value: "tiny" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Coding agent" }));
    expect(screen.getByRole("alert").textContent).toBe("One request this size is too big for Tiny 1. It handles up to 3K tokens in all.");
    expect(screen.getByLabelText<HTMLSelectElement>("What is it for?").value).toBe("coding");
    fireEvent.change(model(), { target: { value: "top" } });
    type("Output tokens in each answer", "9,000");
    expect(screen.getByRole("alert").textContent).toContain("200K tokens in all, and answers of up to 8K.");
  });

  it("opens on the model named in the address, until another is chosen", async () => {
    window.location.hash = "#thrifty";
    await open();
    expect(model().value).toBe("thrifty");
    fireEvent.change(model(), { target: { value: "top" } });
    act(() => { window.location.hash = "#main"; window.dispatchEvent(new Event("hashchange")); });
    expect(model().value).toBe("top");
  });
});
