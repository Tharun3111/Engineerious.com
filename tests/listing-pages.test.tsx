// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PaperView } from "@/lib/papers";
import type { RepoList } from "@/lib/repo-queries";
import { makeStory } from "@/tests/explanation-fixtures";
import { makePaper, makeRepo, makeSummary } from "@/tests/listing-fixtures";

const m = vi.hoisted(() => ({ papers: vi.fn(), paper: vi.fn(), repos: vi.fn(), linking: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/paper-queries", () => ({ getPapers: m.papers, getPaper: m.paper }));
vi.mock("@/lib/repo-queries", () => ({ getRepos: m.repos }));
vi.mock("@/lib/story-queries", () => ({ getStoriesLinking: m.linking }));

import OpenSourcePage, { generateMetadata as openMetadata } from "@/app/open-source/page";
import PaperPage, { generateMetadata as paperMetadata, paperJsonLd } from "@/app/papers/[id]/page";
import PapersPage, { generateMetadata as papersMetadata } from "@/app/papers/page";
import { ListingControls } from "@/components/ListingControls";

type Values = Record<string, string | string[]>;
const papersPage = async (values: Values = {}) => renderToStaticMarkup(await PapersPage({ searchParams: Promise.resolve(values) }));
const params = { params: Promise.resolve({ id: "2612.00001" }) };
const paperPage = async () => renderToStaticMarkup(await PaperPage(params));
const openPage = async (values: Values = {}) => renderToStaticMarkup(await OpenSourcePage({ searchParams: Promise.resolve(values) }));
const list = (papers: PaperView[], error: string | null = null) => m.papers.mockResolvedValue({ papers, error });
const show = (repos: RepoList["repos"], error: string | null = null) => m.repos.mockResolvedValue({ repos, checkedAt: repos.length > 0 ? "2026-12-25T08:30:00.000Z" : null, error });
const explained = makePaper("2612.00001", { summary: makeSummary(), votes: 90, repoUrl: "https://github.com/acme/fold" });

beforeEach(() => {
  list([]);
  show([]);
  m.paper.mockResolvedValue({ paper: explained, error: null });
  m.linking.mockResolvedValue([]);
  vi.stubGlobal("fetch", m.fetch);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("papers list", () => {
  it("shows votes, a plain summary with its label, and code", async () => {
    list([explained, makePaper("2612.00002", { votes: 1, authors: [] })]);
    expect(await papersPage()).not.toContain('class="index"');
    const html = await papersPage();
    expect(html).toContain('data-feed-state="ok"');
    expect(html.indexOf("2612.00001")).toBeLessThan(html.indexOf("2612.00002"));
    expect(html).toContain(makeSummary().inShort);
    expect(html).toContain("AI-generated");
    expect(html).toMatch(/>1<\/span>vote</);
    expect(html).toContain('href="https://github.com/acme/fold"');
    expect(html).toContain("Hugging Face Papers");
  });

  it("puts the first three on cards, then measures the rest against the first", async () => {
    list([explained, ...[60, 50, 45, 1].map((votes, index) => makePaper(`2612.0001${index}`, { votes, summary: index === 2 ? makeSummary() : null }))]);
    const html = await papersPage();
    expect([...html.matchAll(/<span class="font-semibold text-fg">([^<]+)/g)].map(([, label]) => label)).toEqual(["Most votes", "Second", "Third"]);
    expect(html).toContain('<ol start="4" data-topic="research" class="index">');
    expect([...html.matchAll(/--share:([\d.]+)/g)].map(([, share]) => Number(share))).toEqual([0.5, 1 / 90].map((share) => expect.closeTo(share, 5)));
    expect(html).toMatch(/>1<\/span><span[^>]*>vote</);
  });

  it("does not mention AI when nothing here was written by it", async () => {
    list([makePaper()]);
    const html = await papersPage();
    expect(html).not.toContain("AI-generated");
    expect(html).not.toContain("written by AI");
  });

  it("tells an outage, an empty site and an empty filter apart", async () => {
    expect(await papersPage()).toContain('data-feed-state="empty"');
    list([], "down");
    expect(await papersPage()).toMatch(/data-feed-state="error".*role="alert"/);
    list([makePaper()]);
    const filtered = await papersPage({ code: "1" });
    expect(filtered).toContain("No recent paper comes with code.");
    expect(filtered).toMatch(/aria-current="true"[^>]*href="\/papers"/);
  });

  it("keeps filtered copies out of search engines", async () => {
    expect((await papersMetadata({ searchParams: Promise.resolve({}) })).robots).toBeUndefined();
    expect(await papersMetadata({ searchParams: Promise.resolve({ period: "month" }) })).toMatchObject({ title: "Popular AI papers this month, explained", robots: { index: false }, alternates: { canonical: "/papers" } });
  });
});

describe("paper page", () => {
  it("explains the paper, defines terms, and links to the source, code and news", async () => {
    m.linking.mockResolvedValue([makeStory(4)]);
    list([explained, makePaper("2612.00002")]);
    const html = await paperPage();
    for (const text of ["In plain words", "AI-generated", "from the abstract only", "What they report", "Keep in mind", "Words to know", "In the news", "Popular this week"]) expect(html, text).toContain(text);
    expect(html).toContain('href="https://arxiv.org/abs/2612.00001"');
    expect(html).toContain("See the code");
    expect(html).not.toContain("<details open");
    expect(html).toContain('href="/papers/2612.00002"');
    const matches = m.linking.mock.calls[0][0];
    expect([matches("https://arxiv.org/pdf/2612.00001v3"), matches("https://arxiv.org/abs/2612.00002")]).toEqual([true, false]);
  });

  it("leaves out what a summary does not have", async () => {
    m.paper.mockResolvedValue({ paper: { ...explained, votes: 1, repoUrl: null, summary: makeSummary({ caution: null, terms: [] }) }, error: null });
    const html = await paperPage();
    for (const text of ["Keep in mind", "Words to know", "See the code", "In the news", "Popular this week"]) expect(html, text).not.toContain(text);
    expect(html).toContain("1 vote<");
  });

  it("opens the authors' own words when there is no summary", async () => {
    m.paper.mockResolvedValue({ paper: makePaper(), error: null });
    const html = await paperPage();
    expect(html).toContain("no plain-language summary");
    expect(html).toMatch(/<details[^>]*open/);
    expect(html).not.toContain("AI-generated");
  });

  it("handles an outage and an unknown paper differently", async () => {
    m.paper.mockResolvedValue({ paper: null, error: "down" });
    expect(await paperPage()).toContain('data-feed-state="error"');
    expect(await paperMetadata(params)).toEqual({ title: "AI papers" });
    m.paper.mockResolvedValue({ paper: null, error: null });
    await expect(paperPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await paperMetadata(params)).toMatchObject({ title: "Paper not found", robots: { index: false } });
  });

  it("describes itself honestly to search engines", async () => {
    expect(await paperMetadata(params)).toMatchObject({ title: `${explained.title}, in plain words`, description: makeSummary().inShort, robots: { index: true } });
    m.paper.mockResolvedValue({ paper: makePaper(), error: null });
    expect(await paperMetadata(params)).toMatchObject({ title: makePaper().title, description: expect.stringContaining("Ada One, Ben Two"), robots: { index: false } });
    m.paper.mockResolvedValue({ paper: makePaper("2612.00001", { authors: [] }), error: null });
    expect((await paperMetadata(params)).description).toContain("authors named on arXiv");
    expect(paperJsonLd(explained, "https://x.dev/").itemListElement[2].item).toBe("https://x.dev/papers/2612.00001");
  });
});

describe("open-source page", () => {
  const history = (from: number, to: number) => [{ date: "2026-12-18", stars: from }, { date: "2026-12-25", stars: to }];
  it("shows growth only from our own counts, and states the rules", async () => {
    show([makeRepo(1, { starHistory: history(1_500, 2_000) }), makeRepo(2, { starHistory: history(2_010, 2_000), language: null }), makeRepo(3, { category: "run", starHistory: history(900, 900) }), makeRepo(4, { category: "other" })]);
    const html = await openPage();
    expect(html).toContain("+500 in 7 days");
    expect(html).toContain("−10 in 7 days");
    expect(html).toContain("no change in 7 days");
    expect(html).toContain("stars since June 1, 2026");
    for (const rule of ["at least 500 stars", "30 days", "14 days old", "We have not tested these projects", "Last checked December 25, 2026"]) expect(html.replace(/\s+/g, " "), rule).toContain(rule);
    const chips = [...html.matchAll(/href="\/open-source\?for=(\w+)"/g)].map(([, slug]) => slug);
    expect(chips).toEqual(["agents", "run", "other"]);
  });

  it("filters by use, and pages the rest", async () => {
    show([...Array.from({ length: 30 }, (_, i) => makeRepo(i + 1)), makeRepo(99, { category: "run" })]);
    const filtered = await openPage({ for: "agents" });
    expect(filtered).toContain("Build agents (30)");
    expect(filtered).toContain('href="/open-source?for=agents&amp;all=1"');
    expect(filtered.match(/<li id="project-\d+" /g)).toHaveLength(23);
    expect(await openPage()).toContain('href="/open-source?all=1"');
    const all = await openPage({ all: "1" });
    expect(all.match(/<li id="project-\d+" /g)).toHaveLength(31);
    expect(all).not.toContain("Show all");
    expect(await openPage({ for: "run" })).toContain("<strong>1</strong> project<");
    expect(await openPage({ for: "train" })).toContain("Nothing here today.");
    expect(await openPage({ for: "nope" })).toContain("All projects (31)");
  });

  it("tells an outage from an empty list", async () => {
    const empty = await openPage();
    expect(empty).toContain('data-feed-state="empty"');
    expect(empty).not.toContain("Last checked");
    expect(empty).not.toContain("Filter projects");
    show([], "down");
    expect(await openPage()).toContain('data-feed-state="error"');
  });

  it("names the use in the title", async () => {
    expect(await openMetadata({ searchParams: Promise.resolve({ for: "run" }) })).toMatchObject({ title: "Open-source AI: run models", alternates: { canonical: "/open-source?for=run" } });
    expect(await openMetadata({ searchParams: Promise.resolve({}) })).toMatchObject({ alternates: { canonical: "/open-source" } });
  });
});

describe("admin takedown form", () => {
  const press = (name: string) => {
    fireEvent.change(screen.getByLabelText("Paper or project"), { target: { value: "acme/tool" } });
    fireEvent.click(screen.getByRole("button", { name }));
  };
  it.each([["Take down", "hide", "off the site"], ["Put back", "restore", "back on the site"]])("%s", async (name, action, text) => {
    m.fetch.mockResolvedValue(Response.json({ title: "acme/tool" }));
    render(<ListingControls />);
    press(name);
    expect((await screen.findByRole("status")).textContent).toBe(`acme/tool is ${text}.`);
    expect(JSON.parse(m.fetch.mock.calls[0][1].body)).toEqual({ action, target: "acme/tool" });
  });

  it("treats the Enter key as taking it down", async () => {
    m.fetch.mockResolvedValue(Response.json({ title: "acme/tool" }));
    render(<ListingControls />);
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("status");
    expect(JSON.parse(m.fetch.mock.calls[0][1].body).action).toBe("hide");
  });

  it.each([
    [() => Promise.resolve(Response.json({ error: "That is not listed on the site" }, { status: 404 })), "That is not listed on the site"],
    [() => Promise.resolve(new Response("<html>", { status: 500, statusText: "Oops" })), "500 Oops"],
    [() => Promise.reject("gone"), "gone"],
  ])("reports failure %#", async (respond, text) => {
    m.fetch.mockImplementation(respond);
    render(<ListingControls />);
    press("Take down");
    expect((await screen.findByRole("alert")).textContent).toBe(text);
  });
});
