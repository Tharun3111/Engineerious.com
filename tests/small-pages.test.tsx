// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getItem: vi.fn(), day: vi.fn(), calendar: vi.fn(), pillarPosts: vi.fn(), today: "2026-12-25",
  mermaid: { initialize: vi.fn(), render: vi.fn() },
}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("mermaid", () => ({ default: m.mermaid }));
vi.mock("@/lib/queries", () => ({ getItem: m.getItem }));
vi.mock("@/lib/content/archive", () => ({ getArchiveDay: m.day, getArchiveCalendarData: m.calendar }));
vi.mock("@/lib/content/blog", () => ({ getPostsByPillar: m.pillarPosts }));
vi.mock("@/lib/time", async (original) => ({ ...(await original<typeof import("@/lib/time")>()), todayChicago: () => m.today }));

import ArchiveDayPage, { generateMetadata as dayMetadata } from "@/app/archive/[date]/page";
import ArchivePage from "@/app/archive/page";
import ErrorPage from "@/app/error";
import NotFound from "@/app/not-found";
import OssItemPage from "@/app/open-source/[id]/page";
import PillarPage, { generateMetadata as pillarMetadata, generateStaticParams } from "@/app/pillars/[pillar]/page";
import ResourcesPage from "@/app/resources/page";
import SubmitPage from "@/app/submit/page";
import { DailyQuickSheet } from "@/components/DailyQuickSheet";
import { Diagram } from "@/components/Diagram";
import { EntryTable } from "@/components/EntryTable";
import { HandbookProvenance } from "@/components/HandbookProvenance";
import { KeyFacts } from "@/components/KeyFacts";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { PillarBadge } from "@/components/PillarBadge";
import { ScopeBlock } from "@/components/ScopeBlock";
import { StatTiles } from "@/components/StatTiles";
import { StockStrip } from "@/components/StockStrip";
import { SubmitForm } from "@/components/SubmitForm";
import { TableOfContents } from "@/components/TableOfContents";
import { ThemeSelect } from "@/components/ThemeSelect";
import { TLDR } from "@/components/TLDR";
import { WritingArchive } from "@/components/WritingArchive";
import type { DiagramSpec, Item } from "@/db/schema";
import type { ArchiveRow } from "@/lib/content/archive-filter";
import type { BlogPost } from "@/lib/content/blog";
import { parsePublishedDailyBrief } from "@/lib/daily-brief";
import type { PublishedHandbookEntry } from "@/lib/handbook";
import { RESOURCES } from "@/lib/resources";
import { THEME_KEY } from "@/lib/theme";
import { makeDailyBrief } from "@/tests/daily-fixtures";

const day = new Date("2026-12-24T12:00:00Z");
const item = (more: Partial<Item> = {}) => ({
  id: 7, type: "oss", status: "approved", title: "A tool", url: "https://x.dev/tool", summary: null, aiNote: null, source: "GitHub", sourceSlug: "github",
  sourceWeight: 1, author: null, points: 0, score: 0, firstSeen: day, publishedAt: null, rawJson: null, ...more,
}) as Item;
const post = (slug: string, more: object = {}) => ({ slug, title: `Post ${slug}`, dek: `Dek ${slug}`, pillar: "mcp", tags: [], format: "article", origin: "human", draft: false, readingMinutes: 4, date: day, ...more }) as unknown as BlogPost & ArchiveRow;
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });
const html = (node: React.ReactNode) => renderToStaticMarkup(node);

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const mock of [m.getItem, m.day, m.calendar, m.pillarPosts, m.mermaid.render]) mock.mockReset();
});

describe("project item page", () => {
  const open = async (id: string) => html(await (await OssItemPage(params({ id }))).type({ id, expectedType: "oss" }));

  it("shows everything known about an item", async () => {
    m.getItem.mockResolvedValue(item({ author: "Ada", points: 12, aiNote: "Note text", rawJson: { discussion: "https://hn.dev/1" } }));
    const page = await open("7");
    for (const text of ["Ada", "12 points", "Note text", "Open on x.dev", "https://hn.dev/1", "/open-source"]) expect(page).toContain(text);
  });

  it("keeps quiet about what is missing", async () => {
    m.getItem.mockResolvedValue(item());
    const page = await open("7");
    expect(page).not.toContain("points</p>");
    expect(page).not.toContain("AI-generated note");
    expect(page).not.toContain("discussion");
  });

  it("never asks the database for an id that is not one", async () => {
    for (const id of ["12abc", "-1", "1.5", "", "99999999999", "x"]) await expect(open(id), id).rejects.toThrow("NEXT_NOT_FOUND");
    expect(m.getItem).not.toHaveBeenCalled();
  });

  it("hides items that are missing, of another type, or not approved", async () => {
    for (const row of [null, item({ type: "news" }), item({ status: "pending" })]) {
      m.getItem.mockResolvedValue(row);
      await expect(open("7")).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });
});

describe("archive calendar", () => {
  const open = async (month?: string) => html(await ArchivePage({ searchParams: Promise.resolve({ month }) }));
  beforeEach(() => m.calendar.mockResolvedValue({ activeDates: new Set(["2026-12-24", "2026-12-25", "2026-01-31"]), postDates: new Set(["2026-12-24"]) }));

  it("links the days with something on them, marks today, and stops at this month", async () => {
    const page = await open();
    expect(page).toContain("December 2026");
    expect(page).toContain('aria-label="2026-12-24, includes a blog post"');
    expect(page).toMatch(/aria-label="2026-12-25"[^>]*ring-accent-strong/);
    expect(page).not.toContain("/archive/2026-12-23");
    expect(page).toContain("/archive?month=2026-11");
    expect(page).not.toContain('aria-label="Next month"');
  });

  it("crosses the year in both directions", async () => {
    expect(await open("2026-01")).toContain("/archive?month=2025-12");
    expect(await open("2025-12")).toContain("/archive?month=2026-01");
    expect(await open("2026-02")).toContain("February 2026");
  });

  it("marks an empty today, and shows this month for a month that does not exist", async () => {
    m.calendar.mockResolvedValue({ activeDates: new Set(["2026-12-01"]), postDates: new Set() });
    for (const month of ["2026-13", "2026-00", "junk", "2026-1"]) {
      const page = await open(month);
      expect(page, month).toContain("December 2026");
      expect(page).toContain("ring-rule-strong");
    }
  });

  it("says so when nothing was published yet", async () => {
    m.calendar.mockResolvedValue({ activeDates: new Set(), postDates: new Set() });
    expect(await open()).toContain('data-feed-state="empty"');
  });
});

describe("archive day", () => {
  it("lists posts and items under their own headings", async () => {
    m.day.mockResolvedValue({
      date: "2026-12-24", posts: [post("a", { tldr: "Short version" }), post("b")],
      items: [item({ id: 1, title: "Tool one", points: 3, sourceWeight: 4, publishedAt: day }), item({ id: 2, title: "Tool two", summary: "Plain summary" }), item({ id: 3, title: "Tool three", summary: "Unused summary", aiNote: "Machine note" }), item({ id: 4, type: "news", title: "A story" })],
    });
    const page = html(await ArchiveDayPage(params({ date: "2026-12-24" })));
    for (const text of ["Short version", "/blog/b", "View all open source", "View all news", "Plain summary", "Machine note", "3 pts", 'data-feed-count="3"']) expect(page).toContain(text);
    expect(page.match(/Primary source/g)).toHaveLength(1);
    expect(page).not.toContain("Unused summary");
    expect(page).not.toContain("View all models");
    expect(await dayMetadata(params({ date: "2026-12-24" }))).toMatchObject({ alternates: { canonical: "/archive/2026-12-24" } });
  });

  it("works with items only, and is not found with neither", async () => {
    m.day.mockResolvedValue({ date: "2026-12-24", posts: [], items: [item()] });
    expect(html(await ArchiveDayPage(params({ date: "2026-12-24" })))).not.toContain("archive-day-blog-heading");
    m.day.mockResolvedValue(null);
    await expect(ArchiveDayPage(params({ date: "nope" }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await dayMetadata(params({ date: "nope" }))).toEqual({});
  });
});

describe("pillar pages", () => {
  it("lists a pillar's posts and the other pillars", async () => {
    m.pillarPosts.mockResolvedValue([post("a")]);
    const [first, second] = generateStaticParams();
    const page = html(await PillarPage(params(first)));
    expect(page).toContain("/blog/a");
    expect(page).toContain(`/pillars/${second.pillar}`);
    expect(page).not.toContain(`href="/pillars/${first.pillar}"`);
    expect(await pillarMetadata(params(first))).toMatchObject({ alternates: { canonical: `/pillars/${first.pillar}` } });
  });

  it("points elsewhere when empty, and is not found when unknown", async () => {
    m.pillarPosts.mockResolvedValue([]);
    expect(html(await PillarPage(params({ pillar: "mcp" })))).toContain("No articles in this topic yet.");
    await expect(PillarPage(params({ pillar: "nope" }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await pillarMetadata(params({ pillar: "nope" }))).toEqual({});
  });
});

describe("plain pages", () => {
  it("offers a way on from an error and from a missing page", () => {
    const reset = vi.fn();
    render(<ErrorPage error={new Error("boom")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
    expect(html(<NotFound />)).toContain('href="/"');
  });

  it("links a resource only once it exists", () => {
    expect(html(<ResourcesPage />)).not.toContain("View resource");
    RESOURCES.push({ slug: "real", title: "Real guide", description: "d", type: "guide", url: "https://x.dev/guide" });
    try {
      expect(html(<ResourcesPage />)).toContain('href="https://x.dev/guide"');
    } finally {
      RESOURCES.pop();
    }
  });
});

describe("article parts", () => {
  it("show nothing without content", () => {
    for (const node of [
      <TLDR key="1" />, <KeyFacts key="2" />, <KeyFacts key="3" items={[]} />, <StockStrip key="4" />, <StockStrip key="5" quotes={[{ ticker: "A", percentChange: null }]} />,
      <TableOfContents key="6" entries={[]} />, <ScopeBlock key="7" teaches={[]} notCovered={[]} />, <StatTiles key="8" posts={[]} />, <PillarBadge key="9" slug="nope" />,
    ]) expect(html(node)).toBe("");
  });

  it("show what they are given", () => {
    expect(html(<TLDR text="Short" />)).toContain("Short");
    expect(html(<KeyFacts items={["Fact"]} />)).toContain("Fact");
    expect(html(<PillarBadge slug="mcp" />)).toContain("/pillars/mcp");
    const stocks = html(<StockStrip quotes={[{ ticker: "UP", percentChange: 1.25 }, { ticker: "DOWN", percentChange: -2 }, { ticker: "GONE", percentChange: null }]} />);
    expect(stocks).toMatch(/text-positive">UP \+1\.3%/);
    expect(stocks).toMatch(/text-negative">DOWN -2\.0%/);
    expect(stocks).not.toContain("GONE");
    expect(html(<TableOfContents entries={["a", "b", "c", "d"].map((id) => ({ id, text: `Part ${id}` }))} />)).toContain('href="#a"');
    expect(html(<ScopeBlock teaches={["Build"]} notCovered={[]} />)).toContain("Nothing excluded.");
    expect(html(<ScopeBlock teaches={[]} notCovered={["Cost"]} />)).toContain("Not stated yet.");
    expect(html(<StatTiles posts={[post("a"), post("b"), post("c", { pillar: "none" })]} />)).toMatch(/Entries<\/div><div class="tile-v">3<.*tile-v">2</);
  });

  it("counts one story and one source in the singular", () => {
    const base = makeDailyBrief();
    const story = { ...base.stories[0], sourceUrls: base.stories[0].sourceUrls.slice(0, 1) };
    const sheet = (more: object) => html(<DailyQuickSheet brief={parsePublishedDailyBrief(makeDailyBrief(more))} />).replace(/<[^>]*>/g, "");
    expect(sheet({ stories: [story], oneThingToLearn: null, modelToKnow: null, paperWorthKnowing: null })).toMatch(/1 story from 1 source(?!s)/);
    expect(sheet({})).toMatch(/\d+ stories from \d+ sources/);
  });

  it("states model facts only when they are known", () => {
    const entry = (modelFacts?: object) => ({ origin: "human", sourceStatus: "primary", testedStatus: "not_tested", authenticityStatus: "verified", reviewedBy: "R", reviewedAt: day, updatedAt: day, modelFacts, sources: [{ label: "Docs", publisher: "P", url: "https://x.dev", publishedAt: day, accessedAt: day }] }) as unknown as PublishedHandbookEntry;
    const facts = { lab: "Lab", releaseDate: day, accessStatus: "public", openStatus: "open_weights" };
    const full = html(<HandbookProvenance entry={entry({ ...facts, license: "MIT", contextWindow: 200_000, modalities: ["text", "image"], api: true, local: false })} />);
    for (const text of ["open weights", "MIT", "200,000 tokens", "text, image", ">Yes<", ">No<", "Published "]) expect(full).toContain(text);
    expect(html(<HandbookProvenance entry={entry(facts)} />)).not.toContain("License");
    expect(html(<HandbookProvenance entry={entry()} />)).not.toContain("Model facts");
  });
});

describe("diagrams", () => {
  const spec = (more: Partial<DiagramSpec> = {}): DiagramSpec => ({ type: "sequence", title: "Flow", steps: [{ label: 'Say "hi" [now]', detail: "First" }, { label: "Line\nbreak", detail: "Second" }], ...more });

  it("draws cleaned labels, joined only when they are steps", async () => {
    m.mermaid.render.mockResolvedValue({ svg: "<svg data-ok></svg>" });
    const { container, rerender } = render(<Diagram spec={spec()} />);
    await waitFor(() => expect(container.querySelector("svg")).toBeTruthy());
    expect(m.mermaid.render.mock.calls[0][1]).toBe(`graph LR\n  n0["Say 'hi' now"]\n  n1["Line break"]\n  n0 --> n1`);
    rerender(<Diagram spec={spec({ type: "comparison" })} />);
    await waitFor(() => expect(m.mermaid.render).toHaveBeenCalledTimes(2));
    expect(m.mermaid.render.mock.calls[1][1]).not.toContain("-->");
  });

  it("shows nothing for a missing, tiny or broken diagram, or once closed", async () => {
    expect(render(<Diagram />).container.innerHTML).toBe("");
    expect(render(<Diagram spec={spec({ steps: [] })} />).container.innerHTML).toBe("");
    expect(m.mermaid.render).not.toHaveBeenCalled();
    m.mermaid.render.mockRejectedValue(new Error("bad syntax"));
    const { container } = render(<Diagram spec={spec()} />);
    await waitFor(() => expect(console.error).toHaveBeenCalledWith("[Diagram] render failed:", expect.any(Error)));
    expect(container.innerHTML).toBe("");

    let finish: (drawing: { svg: string }) => void = () => {};
    m.mermaid.render.mockReset().mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const closing = render(<Diagram spec={spec()} />);
    await waitFor(() => expect(m.mermaid.render).toHaveBeenCalled());
    closing.unmount();
    await act(async () => finish({ svg: "<svg></svg>" }));
    expect(closing.container.innerHTML).toBe("");
  });
});

describe("writing archive", () => {
  const rows = Array.from({ length: 21 }, (_, i) => post(`p${i}`, { date: new Date(Date.UTC(i === 20 ? 2025 : 2026, 0, i + 1)) }));
  const table = () => document.querySelector("[data-feed-state]")!;

  it("filters, clears and turns pages", () => {
    render(<WritingArchive rows={rows} emptyMessage="None" />);
    const next = () => screen.getByRole("button", { name: "Older" }) as HTMLButtonElement;
    expect(table().getAttribute("data-feed-count")).toBe("20");
    fireEvent.click(next());
    expect(table().getAttribute("data-feed-count")).toBe("1");
    expect(next().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Newer" }));
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();

    fireEvent.click(next());
    fireEvent.change(screen.getByRole("combobox", { name: "Year" }), { target: { value: "2025" } });
    expect(screen.getByRole("status").textContent).toBe("1 of 21 entries");
    expect(screen.queryByRole("navigation")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("status").textContent).toBe("21 of 21 entries");

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "nothing like this" } });
    expect(table().textContent).toContain("Nothing matches those filters.");
    expect(fireEvent.submit(screen.getByRole("search"))).toBe(false);
  });

  it("offers no search over nothing, and counts one entry in the singular", () => {
    const { rerender } = render(<WritingArchive rows={[]} emptyMessage="None yet" />);
    expect(screen.queryByRole("search")).toBeNull();
    expect(screen.getByText("None yet")).toBeTruthy();
    rerender(<WritingArchive rows={rows.slice(0, 1)} emptyMessage="" />);
    expect(screen.getByRole("status").textContent).toBe("1 of 1 entry");
  });

  it("names where each entry comes from", () => {
    const page = html(<EntryTable emptyMessage="" posts={[post("a"), post("b", { origin: "ai_assisted", pillar: "none" }), post("c", { origin: "ai_generated", draft: true })]} />);
    for (const text of [">human<", ">ai-assisted<", ">ai draft<", ">Unfiled<", "Dek c (draft)"]) expect(page).toContain(text);
  });
});

describe("appearance control", () => {
  const select = () => screen.getByRole("combobox", { name: "Appearance" }) as HTMLSelectElement;
  const pick = (value: string) => fireEvent.change(select(), { target: { value } });

  it("starts as System on the server, where no choice is known", () => {
    expect(html(<ThemeSelect />)).toContain('<option value="system" selected="">');
  });

  it("remembers a choice and follows other tabs", () => {
    render(<ThemeSelect />);
    expect(select().value).toBe("system");
    pick("dark");
    expect([select().value, localStorage.getItem(THEME_KEY), document.documentElement.dataset.theme]).toEqual(["dark", "dark", "dark"]);
    localStorage.setItem(THEME_KEY, "light");
    act(() => void window.dispatchEvent(new Event("storage")));
    expect(select().value).toBe("light");
  });

  it("still switches this page when storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } });
    render(<ThemeSelect />);
    pick("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    pick("system");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe("public forms", () => {
  const answers = [
    ["the site's own words", () => Response.json({ ok: false, error: "Enter a valid email address." }, { status: 400 }), "Enter a valid email address."],
    ["a plain message for an empty refusal", () => Response.json({}, { status: 500 }), null],
    ["a plain message for an answer that is not JSON", () => new Response("<html>", { status: 502 }), null],
    ["a plain message when the network is down", () => { throw new TypeError("Failed to fetch"); }, null],
  ] as const;

  it.each(answers)("signup shows %s and keeps the address", async (_, answer, message) => {
    vi.stubGlobal("fetch", vi.fn(async () => answer()));
    const { container } = render(<NewsletterCTA />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "a@x.dev" } });
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(container.querySelector("[data-subscribe-status=error]")?.textContent).toBe(message ?? "We couldn't add this email. Try again in a few minutes."));
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("a@x.dev");
  });

  it("signup passes on a filled bot trap", async () => {
    const send = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", send);
    const { container } = render(<NewsletterCTA variant="compact" />);
    fireEvent.change(container.querySelector("input[name=company]")!, { target: { value: "bot" } });
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(container.querySelector("[data-subscribe-status=ok]")).toBeTruthy());
    expect(send).toHaveBeenCalledWith("/api/subscribe", expect.objectContaining({ body: JSON.stringify({ email: "", company: "bot" }) }));
  });

  it.each(answers)("a tip shows %s and keeps what was typed", async (_, answer, message) => {
    vi.stubGlobal("fetch", vi.fn(async () => answer()));
    const { container } = render(<SubmitForm />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "My tip" } });
    fireEvent.submit(screen.getByTestId("submit-form"));
    expect(screen.getByRole("button", { name: "Submitting…" })).toHaveProperty("disabled", true);
    await waitFor(() => expect(container.querySelector("[data-submit-status=error]")?.textContent).toBe(message ?? "We couldn't submit this link. Try again in a few minutes."));
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("My tip");
  });

  it("a sent tip empties the form", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true })));
    const { container } = render(<SubmitPage />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "My tip" } });
    fireEvent.submit(screen.getByTestId("submit-form"));
    await waitFor(() => expect(container.querySelector("[data-submit-status=ok]")).toBeTruthy());
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("");
  });
});
