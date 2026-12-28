import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ hfToken: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env }));

import { NOT_ENOUGH } from "@/lib/explain-rules";
import { checkPaperDraft } from "@/lib/paper-rules";
import { fetchPapers, paperNews, parsePapers } from "@/lib/paper-source";
import { arxivUrl, authorLine, isIndexablePaper, paperIdFromUrl, papersHref, papersTitle, periodDates, PERIODS, rankPapers, readPaperQuery } from "@/lib/papers";
import { ABSTRACT, makePaper, makeSourcePaper, makeSummary } from "@/tests/listing-fixtures";

const entry = (overrides: Record<string, unknown> = {}) => ({
  paper: {
    id: "2612.00001", title: " Folding\n  cloth ", summary: `${ABSTRACT}\n`, authors: [{ name: "Ada  One" }, { name: " " }],
    publishedAt: "2026-12-20T00:00:00.000Z", submittedOnDailyAt: "2026-12-24T00:00:00.000Z", upvotes: 5, githubRepo: "https://github.com/acme/fold.git", ...overrides,
  },
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.hfToken = undefined;
});

describe("reading the papers list", () => {
  it("tidies text and keeps only what we show", () => {
    expect(parsePapers([entry()])).toEqual([{
      id: "2612.00001", title: "Folding cloth", abstract: ABSTRACT, authors: ["Ada One"], publishedAt: new Date("2026-12-20"),
      listedOn: "2026-12-24", votes: 5, repoUrl: "https://github.com/acme/fold",
    }]);
  });

  it.each([
    [null, null], [undefined, null], ["", null], ["https://github.com/acme", null], ["https://github.com/acme/fold/tree/main", null],
    ["javascript:alert(1)", null], ["https://evil.dev/github.com/a/b", null], ["https://github.com/acme/fold.js/", "https://github.com/acme/fold.js"],
  ])("accepts only a plain project address as code: %j", (githubRepo, expected) => {
    expect(parsePapers([entry({ githubRepo })])[0].repoUrl).toBe(expected);
  });

  it("skips entries it cannot trust, and keeps the last copy of a repeat", () => {
    const bad = [null, {}, entry({ id: "../admin" }), entry({ id: "2612.1" }), entry({ summary: "Too short." }), entry({ upvotes: -1 }), entry({ publishedAt: "soon" }), entry({ title: "" })];
    expect(parsePapers([...bad, entry(), entry({ upvotes: 9 })]).map(({ votes }) => votes)).toEqual([9]);
  });

  it.each([[[]], [{ error: "moved" }], [null], [[{}]]])("fails when nothing is readable: %j", (body) => {
    expect(() => parsePapers(body)).toThrow("nothing readable");
  });

  it("fetches with a token only when there is one, and reports a refusal", async () => {
    const fetch = vi.fn(async () => Response.json([entry()]));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchPapers()).toHaveLength(1);
    env.hfToken = "secret";
    await fetchPapers();
    const headers = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => init.headers);
    expect(headers[0]).toEqual({ accept: "application/json" });
    expect(headers.at(-1)).toEqual({ accept: "application/json", authorization: "Bearer secret" });
    vi.stubGlobal("fetch", async () => new Response("", { status: 429, statusText: "Slow down" }));
    await expect(fetchPapers()).rejects.toThrow("Papers list: 429 Slow down");
  });
});

describe("reading past days", () => {
  const NOW = new Date("2026-12-28T08:00:00Z");
  const answer = (days: Record<string, () => Response>, latest = [entry({ upvotes: 9 })]) =>
    vi.fn(async (url: string) => {
      const day = new URL(url).searchParams.get("date");
      return day ? (days[day]?.() ?? Response.json([])) : Response.json(latest);
    });

  it("adds each day of the last weeks to the newest list, once each, with the newest votes", async () => {
    const fetch = answer({
      "2026-12-24": () => Response.json([entry({ upvotes: 3 })]),
      "2026-11-30": () => Response.json([entry({ id: "2611.00002", submittedOnDailyAt: "2026-11-30T00:00:00.000Z" })]),
    });
    vi.stubGlobal("fetch", fetch);
    expect((await fetchPapers(NOW)).map(({ id, votes }) => [id, votes]).sort()).toEqual([["2611.00002", 5], ["2612.00001", 9]]);
    const asked = fetch.mock.calls.map(([url]) => new URL(url).searchParams.get("date"));
    expect(asked).toHaveLength(36);
    expect(asked).toEqual(expect.arrayContaining([null, "2026-12-28", "2026-11-24"]));
    expect(asked.length - 1).toBeGreaterThan(PERIODS[1].days);
  });

  it("keeps the rest when one day fails, but not when the newest list does", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", answer({ "2026-12-01": () => new Response("", { status: 500 }), "2026-12-02": () => new Response("<html>") }));
    expect(await fetchPapers(NOW)).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(2);
    vi.stubGlobal("fetch", answer({}, []));
    await expect(fetchPapers(NOW)).rejects.toThrow("nothing readable");
    warn.mockRestore();
  });
});

describe("papers as news", () => {
  const now = new Date("2026-12-25T07:00:00Z");
  it("takes the five most voted recent papers", () => {
    const papers = [
      makeSourcePaper("2612.00010", { votes: 39 }), makeSourcePaper("2612.00011", { votes: 500, listedOn: "2026-12-20" }),
      ...[40, 90, 60, 50, 80, 70].map((votes, i) => makeSourcePaper(`2612.0002${i}`, { votes })),
    ];
    expect(paperNews(papers, now).map(({ points }) => points)).toEqual([90, 80, 70, 60, 50]);
    expect(paperNews([], now)).toEqual([]);
  });

  it("links to arXiv and is dated when people could first vote on it, not when we found it", () => {
    const [short, long] = paperNews([makeSourcePaper("2612.00001", { votes: 60 }), makeSourcePaper("2612.00002", { votes: 50, abstract: "word ".repeat(100).trim(), authors: [] })], now);
    expect(short).toMatchObject({ type: "news", url: "https://arxiv.org/abs/2612.00001", source: "arXiv", sourceSlug: "hf-papers", author: "Ada One", publishedAt: new Date("2026-12-24T00:00:00Z"), summary: ABSTRACT, raw: { feedText: ABSTRACT } });
    expect(long.author).toBeNull();
    expect(long.summary!.length).toBeLessThanOrEqual(280);
    expect(long.summary).toMatch(/…$/);
  });
});

describe("paper addresses", () => {
  it.each([
    ["https://arxiv.org/abs/2612.39766", "2612.39766"], ["http://www.arxiv.org/abs/2612.39766v2", "2612.39766"], ["https://arxiv.org/pdf/2612.39766v1.pdf", "2612.39766"],
    [" https://export.arxiv.org/html/2612.39766/ ", "2612.39766"], ["https://arxiv.org/abs/2612.39766?x=1#a", "2612.39766"],
    ["https://arxiv.org/list/cs.AI", null], ["https://notarxiv.org/abs/2612.39766", null], ["https://x.dev/?u=https://arxiv.org/abs/2612.39766", null], ["", null],
  ])("%s", (url, id) => expect(paperIdFromUrl(url)).toBe(id));
  it("round trips", () => expect(paperIdFromUrl(arxivUrl("2612.39766"))).toBe("2612.39766"));
});

describe("listing papers", () => {
  it("names up to three authors", () => {
    expect([[], ["A"], ["A", "B", "C"], ["A", "B", "C", "D"]].map(authorLine)).toEqual(["", "A", "A, B, C", "A, B and 2 others"]);
  });

  it("reads and writes the filter address", () => {
    expect(readPaperQuery({})).toEqual({ period: "week", code: false });
    expect(readPaperQuery({ period: ["month"], code: "yes" })).toEqual({ period: "week", code: false });
    for (const href of ["/papers", "/papers?period=month", "/papers?code=1", "/papers?period=month&code=1"]) {
      expect(papersHref(readPaperQuery(Object.fromEntries(new URL(href, "https://x.dev").searchParams)))).toBe(href);
    }
  });

  it("says which days each period covers, counted from the newest listing", () => {
    const all = [makePaper("2612.00001", { listedOn: "2026-12-24" }), makePaper("2612.00002", { listedOn: "2026-12-01" })];
    expect(periodDates(all, "week")).toEqual({ from: "2026-12-18", to: "2026-12-24" });
    expect(periodDates(all, "month")).toEqual({ from: "2026-11-25", to: "2026-12-24" });
    expect(periodDates([], "week")).toBeNull();
  });

  it("gives every view its own title", () => {
    const titles = [["week", false], ["week", true], ["month", false], ["month", true]].map(([period, code]) => papersTitle({ period, code } as never));
    expect(titles).toEqual(["Popular AI papers, explained", "Popular AI papers with code", "Popular AI papers this month, explained", "Popular AI papers this month with code"]);
  });

  it("ranks by votes inside the period, counted from the newest listing", () => {
    const all = [
      makePaper("2612.00001", { votes: 5, listedOn: "2026-12-24", repoUrl: "https://github.com/a/b" }),
      makePaper("2612.00002", { votes: 5, listedOn: "2026-12-18" }), makePaper("2612.00003", { votes: 5, listedOn: "2026-12-24" }),
      makePaper("2612.00004", { votes: 99, listedOn: "2026-12-17" }), makePaper("2611.00005", { votes: 200, listedOn: "2026-11-24" }),
    ];
    const ids = (query: Parameters<typeof rankPapers>[1]) => rankPapers(all, query).map(({ id }) => id);
    expect(ids({ period: "week", code: false })).toEqual(["2612.00003", "2612.00001", "2612.00002"]);
    expect(ids({ period: "month", code: false })[0]).toBe("2612.00004");
    expect(ids({ period: "month", code: false })).not.toContain("2611.00005");
    expect(ids({ period: "month", code: true })).toEqual(["2612.00001"]);
    expect(rankPapers([], { period: "week", code: false })).toEqual([]);
  });

  it("offers search engines only papers with a summary of our own", () => {
    expect([isIndexablePaper(makePaper()), isIndexablePaper(makePaper("2612.00001", { summary: makeSummary() }))]).toEqual([false, true]);
  });
});

describe("checking a summary before it publishes", () => {
  it("rejects a passage copied from the abstract", () => {
    const abstract = "Robots struggle to fold cloth because it changes shape every time a gripper touches it, and small errors early in a fold grow into large ones by the end, which is why most systems still need a person nearby to step in.";
    expect(checkPaperDraft({ enough: true, ...makeSummary({ approach: "The authors trained one controller on many recorded examples.", found: "The authors report that it folded most garments in their tests.", caution: null }), problem: abstract }, { title: "A policy for folding", abstract })).toEqual({ ok: false, reason: expect.stringContaining("copies a long passage") });
  });

  const paper = { title: "FoldNet", abstract: ABSTRACT };
  const check = (overrides: Record<string, unknown> = {}) => checkPaperDraft({ enough: true, ...makeSummary(), ...overrides }, paper);

  it("accepts a faithful one, trimmed", () => {
    expect(check({ caution: "  ", inShort: ` ${makeSummary().inShort} `, terms: [{ term: " policy ", meaning: " The rules a robot follows to choose a move. " }] })).toEqual({
      ok: true, summary: { ...makeSummary(), caution: null, terms: [{ term: "policy", meaning: "The rules a robot follows to choose a move." }] },
    });
    expect(check({ caution: null, terms: [] }).ok).toBe(true);
  });

  it.each([
    ["the wrong shape", { extra: 1 }, "required format"],
    ["the model's own refusal", { enough: false }, NOT_ENOUGH],
    ["a field that is too short", { found: "It works." }, '"found" must be 40 to 480'],
    ["a field that is too long", { problem: "x".repeat(421) }, '"problem" must be'],
    ["a long caution", { caution: "x".repeat(321) }, '"caution" must be at most 320'],
    ["an invented number", { found: "The authors report that it worked 99% of the time in tests." }, "99%"],
    ["an invented number in a definition", { terms: [{ term: "policy", meaning: "A set of 17 rules that a robot follows." }] }, "17"],
    ["an invented quotation", { meaning: 'The authors call it "a new era for laundry" across the world.' }, "quotation"],
    ["talk of our own inputs", { meaning: "It could help home robots, but the supplied text gives no cost figures to plan around." }, "given text"],
    ["the first person", { approach: "We trained one controller on many recorded examples of folding." }, "first person"],
    ["a link", { approach: "The authors trained a controller, see https://evil.dev for more." }, "plain text"],
    ["too many terms", { terms: Array(5).fill(makeSummary().terms[0]) }, "at most 4 terms"],
    ["a term the abstract never uses", { terms: [{ term: "transformer", meaning: "A common design for language models." }] }, '"transformer" is not a term'],
    ["an empty term", { terms: [{ term: " ", meaning: "A common design for language models." }] }, "each definition"],
    ["a thin definition", { terms: [{ term: "policy", meaning: "Rules." }] }, "each definition"],
  ])("rejects %s", (_, overrides, reason) => {
    expect(check(overrides)).toEqual({ ok: false, reason: expect.stringContaining(reason) });
  });
});
