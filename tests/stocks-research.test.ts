import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ env: {} as Record<string, string | undefined>, complete: vi.fn()}));
vi.mock("@/lib/env", () => ({ env: m.env }));
vi.mock("@/lib/llm", () => ({ complete: m.complete }));

import type { Item } from "@/db/schema";
import { parseStoredFindings, synthesizeResearch } from "@/lib/research";
import { gatherStockQuotes, TRACKED_TICKERS } from "@/lib/stocks";

const price = (dp: unknown, more = {}) => ({ c: 10, d: 1, dp, h: 1, l: 1, o: 1, pc: 1, t: 1, ...more });
let first: Record<string, unknown>;
let second: unknown;
let news: unknown;

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(m.env, { finnhubApiKey: "f", twelvedataApiKey: "t" });
  [first, second, news] = [{}, {}, [{ headline: "Why it moved" }]];
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const address = new URL(url);
    const ticker = address.searchParams.get("symbol")!;
    const body = address.host === "api.twelvedata.com" ? second : address.pathname.endsWith("company-news") ? news : first[ticker];
    if (body instanceof Error) throw body;
    return body instanceof Response ? body : Response.json(body);
  }));
});
const calls = (host: string) => vi.mocked(fetch).mock.calls.map(([url]) => new URL(url as string)).filter((url) => url.host.includes(host));

describe("stock quotes", () => {
  it("does nothing unless both services are set up", async () => {
    m.env.twelvedataApiKey = undefined;
    expect(await gatherStockQuotes()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("spends the second service on the seven biggest moves only", async () => {
    first = Object.fromEntries(TRACKED_TICKERS.map((ticker, i) => [ticker, price(i / 2)]));
    second = Object.fromEntries(TRACKED_TICKERS.map((ticker, i) => [ticker, { percent_change: String(i / 2) }]));
    const quotes = await gatherStockQuotes();
    expect(quotes.map(({ ticker }) => ticker)).toEqual([...TRACKED_TICKERS]);
    expect(quotes.filter(({ crossChecked }) => crossChecked).map(({ ticker }) => ticker)).toEqual(TRACKED_TICKERS.slice(-7));
    expect(quotes.filter(({ flagged }) => flagged)).toEqual([]);
    expect(calls("twelvedata")).toHaveLength(1);
    for (const [, init] of vi.mocked(fetch).mock.calls) expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("holds back a number that the two services do not agree on or cannot confirm", async () => {
    first = { SAME: price(3), DIFF: price(3), ERROR: price(3), WORDS: price(3), GONE: price(3), HUGE: price(-30), FLAT: price(0) };
    second = { SAME: { percent_change: "2.0" }, DIFF: { percent_change: "-3" }, ERROR: { percent_change: "3", status: "error" }, WORDS: { percent_change: "N/A" }, HUGE: { percent_change: "-30" } };
    const quotes = await gatherStockQuotes(Object.keys(first));
    expect(Object.fromEntries(quotes.map(({ ticker, flagReason }) => [ticker, flagReason]))).toEqual({
      SAME: null, FLAT: null, DIFF: "providers disagree by 6.0pp (finnhub 3%, twelvedata -3%)",
      ERROR: expect.stringContaining("second provider"), WORDS: expect.stringContaining("second provider"), GONE: expect.stringContaining("second provider"), HUGE: expect.stringContaining("-30.0% exceeds plausibility"),
    });
    expect(quotes[0]).toMatchObject({ percentChange: 3, headline: "Why it moved", flagged: false });
  });

  it("reports a missing number as missing, never as zero", async () => {
    first = { NULL: price(null), ZERO: price(0, { c: 0, h: 0, l: 0, o: 0, pc: 0 }), EMPTY: {}, DOWN: new Response("", { status: 429 }), DEAD: new Error("offline") };
    for (const quote of await gatherStockQuotes(Object.keys(first))) expect(quote).toMatchObject({ percentChange: null, flagged: true, flagReason: "no usable data", headline: null });
    expect(calls("twelvedata")).toEqual([]);
  });

  it("reads the single-ticker answer, and survives either service failing", async () => {
    first = { ONE: price(2) };
    second = { percent_change: "2.1" };
    expect(await gatherStockQuotes(["ONE"])).toMatchObject([{ flagged: false, crossChecked: true, twelvedata: second }]);
    second = new Response("", { status: 500 });
    for (const answer of [new Response("", { status: 500 }), new Error("offline"), []]) {
      news = answer;
      expect(await gatherStockQuotes(["ONE"])).toMatchObject([{ percentChange: 2, headline: null, flagged: true }]);
    }
    expect(console.warn).toHaveBeenCalledTimes(3);
  });
});

describe("research stage", () => {
  const finding = { title: "T", summary: "S", sourceUrls: ["https://a.dev/1"], category: "research", novelty: "high" };
  const result = (more = {}) => ({ url: "https://a.dev/1", title: "A", content: "short", rawContent: null, score: 1, ...more });
  const input = {
    gathered: [{ query: "q1", results: [result(), result({ url: "https://a.dev/2", rawContent: "x".repeat(3_000) })] }, { query: "q2", results: [] }],
    recentItems: [{ title: "I", url: "https://i.dev", source: "Lab", summary: "sum" }, { title: "J", url: "https://j.dev", source: "Lab", summary: null }] as Item[],
    stockQuotes: [["UP", 2.5, "Why", null], ["DOWN", -4, null, "check"], ["FLAT", 1, null, null], ["NONE", null, null, null]].map(([ticker, percentChange, headline, flagReason]) => ({ ticker, percentChange, headline, flagReason, flagged: Boolean(flagReason), crossChecked: true, finnhub: null, twelvedata: null })) as Parameters<typeof synthesizeResearch>[0]["stockQuotes"],
  };
  const empty = { gathered: [], recentItems: [], stockQuotes: [] };

  it("gives the model everything found, shortened", async () => {
    m.complete.mockResolvedValue("```json\n" + JSON.stringify({ findings: [finding], coverageNotes: "n" }) + "\n```");
    expect(await synthesizeResearch(input)).toEqual({ findings: [finding], coverageNotes: "n" });
    const { prompt } = m.complete.mock.calls[0][0];
    for (const text of ["[A](https://a.dev/1)\n    short", '### Search: "q2"\n  (no results)', "[I](https://i.dev) — Lab: sum", "[J](https://j.dev) — Lab\n", 'UP: 2.50% — "Why"', "DOWN: -4.00% [FLAGGED: check]"]) expect(prompt, text).toContain(text);
    expect(prompt).not.toMatch(/x{1501}|FLAT|NONE/);
  });

  it("refuses broken and misshapen answers", async () => {
    for (const [answer, error] of [
      ["not json", "invalid JSON"], ['{"findings":[{}]}', "failed schema validation"],
    ]) {
      m.complete.mockResolvedValueOnce(answer);
      await expect(synthesizeResearch(input), answer).rejects.toThrow(error);
    }
    m.complete.mockResolvedValueOnce('{"findings":[]}');
    expect(await synthesizeResearch(empty)).toEqual({ findings: [] });
    expect(m.complete.mock.lastCall![0].prompt).toMatch(/\(none\)[\s\S]*\(no notable moves today\)/);
  });

  it("leaves out only the finding that cites a page nobody gathered", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    m.complete.mockResolvedValueOnce(JSON.stringify({ findings: [{ ...finding, sourceUrls: ["https://a.dev/1", "https://made-up.dev"] }, finding] }));
    expect((await synthesizeResearch(input)).findings).toEqual([finding]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("dropped 1 finding"));
  });

  it("checks stored findings again when they are read", () => {
    expect(parseStoredFindings(null)).toEqual([]);
    expect(parseStoredFindings([finding])).toEqual([finding]);
    expect(() => parseStoredFindings([{}])).toThrow("Stored research findings failed schema validation");
  });
});
