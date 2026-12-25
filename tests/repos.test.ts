import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ githubToken: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env }));

import { githubReleasesAdapter, githubSearchAdapter, searchProjects } from "@/lib/adapters/github";
import { addStarPoint, categorise, isRepoCategory, momentum, passesRules, rankRepos, repoCategoryLabel, starGain } from "@/lib/repos";
import { isAiStory } from "@/lib/story-relevance";
import { GITHUB_TOPICS, GITHUB_TRACKED_REPOS } from "@/lib/sources";
import { makeCandidate, makeRepo } from "@/tests/listing-fixtures";

const NOW = new Date("2026-12-25T08:30:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

describe("rules for listing a project", () => {
  it("accepts one that just meets every rule", () => {
    expect(passesRules(makeCandidate(1, { stars: 500, createdAt: daysAgo(14), pushedAt: daysAgo(30), description: "Twenty characters ok" }), NOW)).toBe(true);
  });

  it.each([
    ["few stars", { stars: 499 }], ["no licence", { license: null }], ["an unknown licence", { license: "NOASSERTION" }], ["no description", { description: null }],
    ["a thin description", { description: "Agents for all." }], ["too new", { createdAt: daysAgo(13.9) }], ["gone quiet", { pushedAt: daysAgo(30.1) }],
    ["a description most readers cannot read", { description: "一个自己找热点、自己写日报的网站框架 AI" }], ["no words at all", { description: "🚀🚀🚀 12345 67890 !!!!!!" }],
  ])("rejects %s", (_, overrides) => expect(passesRules(makeCandidate(1, overrides), NOW)).toBe(false));

  it.each([
    "Autonomous penetration testing for any site", "Your own uncensored AI on your phone", "Jailbreak workflow for coding agents", "Stealth browser that gets through bot walls",
    "TradingAgents: finance research", "Pay for APIs in USDC with agents", "Ship your first $100K game with AI", "Get 11B free tokens every month", "Reverse engineer anything you like", "NSFW image agent for everyone",
  ])("leaves out %j", (description) => expect(passesRules(makeCandidate(1, { description }), NOW)).toBe(false));

  it("checks the name and tags too, but not parts of innocent words", () => {
    expect(passesRules(makeCandidate(1, { name: "acme/all_uncensored-ai" }), NOW)).toBe(false);
    expect(passesRules(makeCandidate(1, { name: "acme/TradingAgents" }), NOW)).toBe(false);
    expect(passesRules(makeCandidate(1, { name: "acme/DeepFakes" }), NOW)).toBe(false);
    expect(passesRules(makeCandidate(1, { topics: ["llm", "pentest"] }), NOW)).toBe(false);
    for (const description of ["Assess and class agents by tradition", "Voice AI assistant for $0 on Android", "Backtrack through a leakproof agent plan"]) {
      expect(passesRules(makeCandidate(1, { description }), NOW), description).toBe(true);
    }
  });
});

describe("what a project is for", () => {
  it.each([
    ["Evaluate and trace LLM apps", "evaluate"], ["Awesome list of LLM apps", "learn"], ["An MCP server for your calendar", "connect"], ["RAG pipelines over documents", "search"],
    ["A coding agent for the terminal", "code"], ["Fast LLM inference on plain CPUs", "run"], ["Fine-tune models at home", "train"], ["A framework for multi-agent work", "agents"], ["3D modelling in Python", "other"],
  ])("%s → %s", (description, category) => expect(categorise({ name: "acme/thing", description, topics: [] })).toBe(category));

  it("uses tags only when the description says nothing, and only for agents", () => {
    expect(categorise({ name: "acme/tern", description: "Terminal with the workspace wired in", topics: ["mcp", "ai-agents"] })).toBe("agents");
    expect(categorise({ name: "acme/tern", description: "Terminal with the workspace wired in", topics: ["mcp"] })).toBe("other");
  });

  it("knows its own categories", () => {
    expect([isRepoCategory("run"), isRepoCategory("nope"), isRepoCategory(["run"])]).toEqual([true, false, false]);
    expect(repoCategoryLabel("run")).toBe("Run models");
  });
});

describe("growth", () => {
  const point = (date: string, stars: number) => ({ date, stars });
  it("keeps one point a day for five weeks", () => {
    const history = [point("2026-11-20", 1), point("2026-11-21", 2), point("2026-12-24", 3), point("2026-12-25", 4)];
    expect(addStarPoint(history, point("2026-12-25", 9))).toEqual([history[1], history[2], point("2026-12-25", 9)]);
    expect(addStarPoint([], point("2026-12-25", 9))).toEqual([point("2026-12-25", 9)]);
  });

  it("states a gain only from at least three days of our own counts", () => {
    expect(starGain([])).toBeNull();
    expect(starGain([point("2026-12-25", 5)])).toBeNull();
    expect(starGain([point("2026-12-23", 1), point("2026-12-25", 5)])).toBeNull();
    expect(starGain([point("2026-12-22", 1), point("2026-12-25", 5)])).toEqual({ stars: 4, days: 3 });
    expect(starGain([point("2026-12-10", 1), point("2026-12-18", 100), point("2026-12-25", 90)])).toEqual({ stars: -10, days: 7 });
  });

  it("lets a small fast project beat a famous one, then breaks ties the same way every time", () => {
    const grown = (stars: number, gain: number) => [point("2026-12-18", stars - gain), point("2026-12-25", stars)];
    const famous = makeRepo(1, { stars: 200_000, starHistory: grown(200_000, 2_000) });
    const small = makeRepo(2, { stars: 1_000, starHistory: grown(1_000, 400), category: "run" });
    const twins = [makeRepo(4, { stars: 700, starHistory: grown(700, 0) }), makeRepo(3, { stars: 700, starHistory: grown(700, 0) }), makeRepo(5, { stars: 800, starHistory: grown(800, 0) })];
    expect(rankRepos([...twins, famous, small], null, NOW).map(({ id }) => id)).toEqual([2, 1, 5, 3, 4]);
    expect(rankRepos([famous, small], "run", NOW).map(({ id }) => id)).toEqual([2]);
  });

  it("falls back to the project's whole life before there is history", () => {
    expect(momentum({ stars: 100, starHistory: [], createdAt: daysAgo(70).toISOString() }, NOW)).toBeCloseTo(1);
    expect(momentum({ stars: 100, starHistory: [], createdAt: NOW.toISOString() }, NOW)).toBeCloseTo(70);
  });
});

describe("GitHub", () => {
  const fetch = vi.fn();
  const repo = (id: number, overrides: Record<string, unknown> = {}) => ({
    id, full_name: `acme/p${id}`, html_url: `https://github.com/acme/p${id}`, description: " Two\n lines ", stargazers_count: 1_000, language: "Go",
    created_at: "2026-10-01T00:00:00Z", pushed_at: "2026-12-24T00:00:00Z", owner: { login: "acme" }, topics: ["llm"], license: { spdx_id: "MIT" }, ...overrides,
  });
  const release = (tag_name: string, overrides: Record<string, unknown> = {}) => ({
    html_url: `https://github.com/x/releases/${tag_name}`, name: null, tag_name, body: "Notes\n\n here", draft: false, prerelease: false, published_at: "2026-12-24T00:00:00Z", author: { login: "bot" }, ...overrides,
  });
  beforeEach(() => vi.stubGlobal("fetch", fetch));
  afterEach(() => {
    fetch.mockReset();
    env.githubToken = undefined;
  });

  it("finds projects in two requests and merges them", async () => {
    fetch.mockResolvedValueOnce(Response.json({ items: [repo(1), repo(2, { description: null, topics: undefined, license: null })] })).mockResolvedValueOnce(Response.json({ items: [repo(1, { stargazers_count: 1_001 }), repo(3)] }));
    const found = await searchProjects(NOW);
    expect(found.map(({ id, stars }) => [id, stars])).toEqual([[1, 1_001], [2, 1_000], [3, 1_000]]);
    expect(found[0]).toMatchObject({ name: "acme/p1", description: "Two lines", license: "MIT", topics: ["llm"], pushedAt: new Date("2026-12-24") });
    expect(found[1]).toMatchObject({ description: null, license: null, topics: [] });
    const queries = fetch.mock.calls.map(([url]) => new URL(url).searchParams.get("q"));
    expect(queries[0]).toContain("pushed:>=2026-11-25");
    expect(queries[1]).toContain("created:>=2026-08-27");
  });

  it("stays inside the ten searches a minute allowed without a token", () => {
    expect(GITHUB_TOPICS.length + 2).toBeLessThan(10);
  });

  it("fails loudly when it finds nothing or is refused", async () => {
    fetch.mockImplementation(async () => Response.json({}));
    await expect(searchProjects(NOW)).rejects.toThrow("no projects");
    fetch.mockImplementation(async () => new Response("", { status: 403, statusText: "Forbidden", headers: { "x-ratelimit-remaining": "0" } }));
    await expect(searchProjects(NOW)).rejects.toThrow("403 Forbidden (rate limit exhausted)");
    fetch.mockImplementation(async () => new Response("", { status: 500, statusText: "Oops" }));
    await expect(searchProjects(NOW)).rejects.toThrow(/500 Oops$/);
  });

  it("turns search results into items for the editors", async () => {
    env.githubToken = "secret";
    fetch.mockImplementation(async () => Response.json({}));
    fetch.mockResolvedValueOnce(Response.json({ items: [repo(1), repo(2, { description: null, stargazers_count: 0 }), repo(3, { description: " " }), repo(4, { description: "x".repeat(400) })] }));
    const items = await githubSearchAdapter.fetch();
    expect(githubSearchAdapter.enabled()).toBe(true);
    expect(fetch.mock.calls[0][1].headers.authorization).toBe("Bearer secret");
    expect(items.map(({ summary, points }) => [summary?.length ?? null, points])).toEqual([[9, 30], [null, 0], [null, 30], [280, 30]]);
  });

  it("names larger releases as news and leaves the rest as tags", async () => {
    expect(githubReleasesAdapter.enabled()).toBe(true);
    const byRepo: Record<string, unknown[]> = {
      "vllm-project/vllm": [release("v0.12.0"), release("v0.12.1"), release("v0.13.0", { prerelease: true, author: null, published_at: null, body: null }), release("v9.0.0", { draft: true })],
      "langchain-ai/langchain": [release("langchain==2.1.0"), release("langchain-core==2.1.0")],
      "ggml-org/llama.cpp": [release("v1.0.0")],
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    fetch.mockImplementation(async (url: string) => {
      const name = GITHUB_TRACKED_REPOS.find((tracked) => url.includes(tracked))!;
      return name === "openai/openai-python" ? new Response("", { status: 404 }) : Response.json(byRepo[name] ?? []);
    });
    const items = await githubReleasesAdapter.fetch();
    expect(items.map(({ title }) => title)).toEqual([
      "langchain-ai/langchain langchain==2.1.0", "langchain-ai/langchain langchain-core==2.1.0", "vLLM 0.12.0 released", "vllm-project/vllm v0.12.1", "vllm-project/vllm v0.13.0", "ggml-org/llama.cpp v1.0.0",
    ].map((title) => (title.endsWith("langchain==2.1.0") ? "LangChain 2.1.0 released" : title)));
    expect(items.map((item) => isAiStory({ title: item.title, summary: item.summary!, sourceSlug: item.sourceSlug }))).toEqual([true, false, true, false, false, false]);
    expect(items[2].raw).toMatchObject({ feedText: "Notes here" });
    expect(items[4]).toMatchObject({ author: "vllm-project", publishedAt: null, raw: { feedText: undefined } });
    expect(warn).toHaveBeenCalledOnce();
  });
});
