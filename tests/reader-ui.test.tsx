// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReaderFeed } from "@/lib/reader-feed";
import { makeExplanation, makeStory } from "@/tests/explanation-fixtures";

const m = vi.hoisted(() => ({ top: vi.fn(), explain: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, useRouter: () => ({}) }));
vi.mock("@/lib/story-queries", () => ({ getTopStories: m.top }));
vi.mock("@/lib/explanation-queries", () => ({ getExplanation: m.explain }));

import { GET } from "@/app/api/reader-feed/route";
import RolePage, { dynamicParams, generateMetadata, generateStaticParams } from "@/app/for/[role]/page";
import YouPage, { metadata as youMetadata } from "@/app/you/page";
import { AudienceNotes } from "@/components/AudienceNotes";
import { FollowTopic, RolePicker, RoleToggle, SaveStory } from "@/components/ReaderChoices";
import { ReaderStories } from "@/components/ReaderStories";
import { NEW_READER, READER_KEY, readReader, updateReader, type Reader } from "@/lib/reader";

const notes = { engineers: "Note for E", leaders: "Note for L", everyone: "Note for P" };
const FEED: ReaderFeed = {
  createdAt: "2026-12-24T12:00:00.000Z",
  entries: [
    { story: makeStory(1), rankWeight: 6, notes },
    { story: makeStory(2, { topics: ["agents"] }), rankWeight: 5, notes: null },
    { story: makeStory(3, { topics: ["policy"] }), rankWeight: 5, notes },
  ],
};
const choose = (change: Partial<Reader>) => act(() => void updateReader(() => ({ ...NEW_READER, ...change })));
const button = (name: string) => screen.getByRole("button", { name });
const headlines = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
const home = (shown: number[] = []) => render(<><RolePicker /><ReaderStories count={3} shown={shown}><p>Same for everyone</p></ReaderStories></>);

beforeEach(() => {
  updateReader(() => NEW_READER);
  m.fetch.mockImplementation(async () => Response.json(FEED));
  m.top.mockResolvedValue({ entries: FEED.entries.map(({ story, rankWeight }) => ({ story, rankWeight })), error: null });
  m.explain.mockImplementation(async (story) => (story.id === 2 ? null : makeExplanation(story, notes)));
  vi.stubGlobal("fetch", m.fetch);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("home page stories", () => {
  it("shows everyone the same page, and asks for nothing, until a choice is made", () => {
    home();
    expect(screen.getByText("Same for everyone")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Choose your role or topics");
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("reorders and explains for a role, without telling the server which", async () => {
    home();
    fireEvent.click(button("Manager"));
    expect(screen.getByRole("status").textContent).toBe("Loading your stories…");
    expect(screen.getByText("Same for everyone")).toBeTruthy();
    await screen.findByRole("heading", { name: "More stories for you" });
    expect(headlines()).toEqual(["Story 3", "Story 1", "Story 2"]);
    expect(screen.getAllByText("Note for L")).toHaveLength(2);
    expect(screen.getAllByText("AI-generated")).toHaveLength(2);
    expect(button("Manager").getAttribute("aria-pressed")).toBe("true");
    expect(m.fetch.mock.calls.map(([url]) => url)).toEqual(["/api/reader-feed"]);

    fireEvent.click(button("Engineer"));
    expect(screen.getByRole("status").textContent).toBe("Ordered for engineers.");
    expect(headlines()).toEqual(["Story 2", "Story 1", "Story 3"]);
    choose({ role: "engineer", topics: ["agents", "policy"] });
    expect(screen.getByRole("status").textContent).toBe("Ordered for engineers, with more on Agents and Policy and law.");
    fireEvent.click(button("Engineer"));
    expect(screen.getByRole("status").textContent).toBe("Ordered with more on Agents and Policy and law.");
    expect(headlines()).toHaveLength(3);
    expect(screen.queryByText("AI-generated")).toBeNull();
    expect(m.fetch).toHaveBeenCalledOnce();
    choose({});
    expect(screen.getByText("Same for everyone")).toBeTruthy();
  });

  it("leaves out stories the page already shows", async () => {
    choose({ role: "manager" });
    home([3]);
    await screen.findByRole("heading", { name: "More stories for you" });
    expect(headlines()).toEqual(["Story 1", "Story 2"]);
  });

  it.each([
    ["an error reply", async () => new Response("", { status: 503 })],
    ["no connection", async () => { throw new Error("offline"); }],
  ])("keeps the shared stories after %s", async (_, respond) => {
    m.fetch.mockImplementation(respond);
    choose({ role: "engineer" });
    home();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("could not load"));
    expect(screen.getByText("Same for everyone")).toBeTruthy();
    expect(m.fetch).toHaveBeenCalledOnce();
  });

  it("does not call an empty list a failure", async () => {
    m.fetch.mockImplementation(async () => Response.json({ ...FEED, entries: [] }));
    choose({ role: "engineer" });
    home();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("no stories to put in order yet"));
    expect(screen.getByText("Same for everyone")).toBeTruthy();
  });

  it("stops the download when the reader leaves", async () => {
    let signal!: AbortSignal;
    m.fetch.mockImplementation((_url: string, init: RequestInit) => new Promise((_, reject) => {
      signal = init.signal!;
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    }));
    choose({ role: "engineer" });
    home().unmount();
    await Promise.resolve();
    expect(signal.aborted).toBe(true);
  });
});

describe("buttons on other pages", () => {
  it("follow a topic, save a story, and set the home page", () => {
    render(<><FollowTopic topic="policy" /><SaveStory story={{ slug: "a-01234567", title: "A" }} /><RoleToggle role="tech-lead" /></>);
    for (const name of ["Follow Policy and law", "Save story", "Order my home page for tech leads"]) fireEvent.click(button(name));
    expect(readReader()).toEqual({ role: "tech-lead", topics: ["policy"], saved: [{ slug: "a-01234567", title: "A" }], punched: [] });
    for (const name of ["Unfollow Policy and law", "Remove from saved", "Stop using this for my home page"]) fireEvent.click(button(name));
    expect(readReader()).toEqual(NEW_READER);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("say so when the browser will not remember", () => {
    render(<SaveStory story={{ slug: "a-01234567", title: "A" }} />);
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    fireEvent.click(button("Save story"));
    expect(screen.getByRole("alert").textContent).toContain("blocks storage");
    expect(button("Remove from saved")).toBeTruthy();
    write.mockRestore();
  });

  it("put the reader's own notes first on a story", () => {
    render(<AudienceNotes explanation={notes} />);
    const order = () => screen.getAllByRole("definition").map((note) => note.textContent!.at(-1)).join("");
    expect(order()).toBe("PEL");
    for (const [role, expected] of [["engineer", "EPL"], ["tech-lead", "LEP"], ["manager", "LPE"], ["curious", "PEL"]] as const) {
      choose({ role });
      expect(order(), role).toBe(expected);
    }
  });
});

describe("For you page", () => {
  it("stays out of search and starts empty", () => {
    expect(youMetadata.robots).toEqual({ index: false, follow: true });
    render(<YouPage />);
    expect(screen.getByText(/Nothing saved yet/)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Start again" })).toBeNull();
  });

  it("does not say nothing is saved before it has looked", () => {
    const page = renderToStaticMarkup(<YouPage />);
    expect(page).toContain("Looking in this browser");
    expect(page).not.toContain("Nothing saved yet");
  });

  it("changes, removes, and clears choices, keeping keyboard focus on the page", () => {
    render(<YouPage />);
    fireEvent.click(button("Curious"));
    expect(screen.getByRole("link", { name: "See AI news for curious people" }).getAttribute("href")).toBe("/for/curious");
    fireEvent.click(button("Models"));
    choose({ ...readReader(), saved: [{ slug: "a-01234567", title: "A" }, { slug: "b-01234567", title: "B" }] });
    const region = within(screen.getByRole("region", { name: "Saved stories" }));
    expect(region.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/news/a-01234567", "/news/b-01234567"]);
    fireEvent.click(button("Remove A"));
    expect(readReader().saved).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe("Saved stories");
    // Each thing goes on its own, and only after a second click.
    fireEvent.click(button("Reset role and topics"));
    expect(readReader().role).toBe("curious");
    fireEvent.click(button("Reset role and topics"));
    expect(screen.queryByRole("button", { name: "Yes, reset" })).toBeNull();
    fireEvent.click(button("Reset role and topics"));
    fireEvent.click(button("Yes, reset"));
    expect([readReader().role, readReader().topics, readReader().saved.length]).toEqual([null, [], 1]);
    expect(document.activeElement?.textContent).toBe("Saved stories");
    fireEvent.click(button("Delete saved stories"));
    expect(screen.getByText("This deletes 1 saved story.")).toBeTruthy();
    choose({ saved: [{ slug: "a-01234567", title: "A" }, { slug: "b-01234567", title: "B" }], punched: [{ date: "2026-12-24", role: "engineer" }] });
    expect(screen.getByText("This deletes 2 saved stories.")).toBeTruthy();
    fireEvent.click(button("Yes, delete"));
    fireEvent.click(button("Forget days marked as read"));
    fireEvent.click(button("Yes, forget"));
    expect(localStorage.getItem(READER_KEY)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Start again" })).toBeNull();
  });
});

describe("role pages", () => {
  const params = (role: string) => ({ params: Promise.resolve({ role }) });
  const page = async (role: string) => renderToStaticMarkup(await RolePage(params(role)));

  it("exist for the four roles only", async () => {
    expect(dynamicParams).toBe(false);
    expect(generateStaticParams()).toEqual(["engineer", "tech-lead", "manager", "curious"].map((role) => ({ role })));
    await expect(page("boss")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await generateMetadata(params("boss"))).toMatchObject({ robots: { index: false } });
  });

  it("explain each story for that role and label it", async () => {
    const lead = await page("tech-lead");
    expect(lead).toContain("AI news for tech leads");
    for (const text of ["Note for L", "Note for E", "AI-generated", "No person checked them first", "Excerpt 2."]) expect(lead, text).toContain(text);
    expect(lead).not.toContain("Excerpt 1.");
    expect(await page("curious")).not.toContain("Note for L");
  });

  it("do not mention AI when it wrote nothing", async () => {
    m.explain.mockResolvedValue(null);
    expect(await page("manager")).not.toContain("AI-generated");
  });

  it("tell an outage from an empty list", async () => {
    m.top.mockResolvedValue({ entries: [], error: null });
    expect(await page("manager")).toContain('data-feed-state="empty"');
    expect(await generateMetadata(params("manager"))).toMatchObject({ robots: { index: false, follow: true } });
    m.top.mockResolvedValue({ entries: [], error: "down" });
    expect(await page("manager")).toContain('data-feed-state="error"');
    expect((await generateMetadata(params("manager"))).robots).toBeUndefined();
  });

  it("are indexed once three stories are explained", async () => {
    m.explain.mockImplementation(async (story) => makeExplanation(story));
    expect((await generateMetadata(params("engineer"))).robots).toBeUndefined();
  });
});

describe("the shared story file", () => {
  it("holds stories and notes, and nothing about the reader", async () => {
    const response = await GET();
    const body = (await response.json()) as ReaderFeed;
    expect(response.status).toBe(200);
    expect(body.entries.map((entry) => entry.notes)).toEqual([notes, null, notes]);
    expect(m.top).toHaveBeenCalledWith({ limit: 60, keepLastGood: true });
  });

  it("reports an outage without its cause", async () => {
    m.top.mockResolvedValue({ entries: [], error: "password authentication failed" });
    const response = await GET();
    expect([response.status, await response.json()]).toEqual([503, { error: "Stories could not load." }]);
  });
});
