// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ calendar: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, useRouter: () => ({}) }));
vi.mock("@/lib/calendar-queries", () => ({ getCalendar: m.calendar }));

import MonthPage, * as month from "@/app/calendar/[month]/page";
import * as feeds from "@/app/calendar/feeds/[feed]/route";
import CalendarHome, { metadata } from "@/app/calendar/page";
import HomePage from "@/app/page";
import { HeroCalendar } from "@/components/HeroCalendar";
import type { CalendarData, DateRange } from "@/lib/calendar";
import { NEW_READER, readReader, updateReader } from "@/lib/reader";
import { VISIT_KEY } from "@/lib/visits";
import { makeCalendar, makeCalendarStory as story } from "@/tests/calendar-fixtures";

const NOW = new Date("2027-01-02T12:00:00Z");
const TODAY = "2027-01-02";
const STORIES = [
  story(1, "2026-12-15", { topics: ["policy"], weight: 8 }),
  story(2, "2026-12-30", { topics: ["models"], weight: 5, publishers: 3, notes: { engineers: "Note for engineers.", leaders: "Note for leaders." }, explained: true }),
  story(3, "2026-12-30", { topics: ["business"], weight: 4 }),
  story(4, "2027-01-01", { topics: ["tools"], weight: 4 }),
];
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const heading = () => screen.getAllByRole("heading", { level: 2 })[0].textContent;
const params = (value: string) => ({ params: Promise.resolve({ month: value }) });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  updateReader(() => NEW_READER);
  m.calendar.mockImplementation(async (range: DateRange, today: string) => ({ calendar: makeCalendar(range, today, STORIES), error: null }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("the calendar page", () => {
  const open = async () => render(await CalendarHome());

  it("starts on the newest day with news, for engineers", async () => {
    await open();
    expect(heading()).toBe("Story 4");
    expect(button(/^January 1, 2027/).getAttribute("aria-pressed")).toBe("true");
    // Weeks before the first story are left out; months are named where they start.
    expect(within(screen.getByRole("list", { name: "Days" })).getAllByRole("listitem")).toHaveLength(21);
    expect(screen.getByText("Dec")).toBeTruthy();
    expect(document.querySelector("[data-feed-state=ok] [data-today]")?.textContent).toBe("2");
    expect(button("Day after →")).toHaveProperty("disabled", true);
    expect(metadata.alternates).toEqual({ canonical: "/calendar" });
  });

  it("opens the day a reader picks, and puts it in the address", async () => {
    await open();
    fireEvent.click(button(/^December 30, 2026/));
    expect(window.location.hash).toBe("#2026-12-30");
    expect(heading()).toBe("Story 2");
    const sheet = within(document.querySelector<HTMLElement>(".sheet-stack")!);
    expect(sheet.getByText("Note for engineers.")).toBeTruthy();
    expect(sheet.getByText("AI-generated")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Also that day" })).getByRole("link").getAttribute("href")).toBe("/news/story-3-01234567");
    fireEvent.click(button("← Day before"));
    expect([window.location.hash, heading()]).toEqual(["#2026-12-15", "Story 1"]);
    expect(button("← Day before")).toHaveProperty("disabled", true);
    fireEvent.click(button("Day after →"));
    expect(heading()).toBe("Story 2");
  });

  it("follows a shared address, and ignores one without news", async () => {
    window.history.replaceState(null, "", "#2026-12-15");
    await open();
    expect(heading()).toBe("Story 1");
    act(() => {
      window.history.replaceState(null, "", "#2026-12-16");
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(heading()).toBe("Story 4");
  });

  it("changes with the role, and shares that choice with the rest of the site", async () => {
    await open();
    fireEvent.click(button(/^December 30, 2026/));
    fireEvent.click(within(screen.getByRole("group", { name: "Show the calendar for" })).getByRole("button", { name: "Manager" }));
    expect(readReader().role).toBe("manager");
    expect(heading()).toBe("Story 3");
    expect(screen.getByText(/For managers/)).toBeTruthy();
  });

  it("warns when the browser will not keep the role", async () => {
    await open();
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    fireEvent.click(within(screen.getByRole("group", { name: "Calendar for" })).getByRole("button", { name: "Curious" }));
    expect(screen.getByRole("alert").textContent).toContain("blocks storage");
    write.mockRestore();
  });

  it("is complete before any script runs", async () => {
    const page = renderToStaticMarkup(await CalendarHome());
    for (const text of ["Story 4", "Story 1", "Been away? Start with these", "engineer-daily.ics"]) expect(page, text).toContain(text);
  });

  it("tells an outage from a calendar with nothing in it", async () => {
    m.calendar.mockImplementation(async (range: DateRange, today: string) => ({ calendar: makeCalendar(range, today, []), error: null }));
    expect(renderToStaticMarkup(await CalendarHome())).toContain('data-feed-state="empty"');
    m.calendar.mockImplementation(async (range: DateRange, today: string) => ({ calendar: makeCalendar(range, today, []), error: "password wrong" }));
    const broken = renderToStaticMarkup(await CalendarHome());
    expect(broken).toContain('data-feed-state="error" role="alert"');
    expect(broken).not.toContain("password");
    expect(broken).not.toContain("Been away?");
  });
});

describe("catching up", () => {
  const titles = () => within(screen.getByRole("region", { name: /away|last here/ })).queryAllByRole("heading", { level: 3 }).map((item) => item.textContent);

  it("offers the past week, or longer", async () => {
    render(await CalendarHome());
    expect(titles()).toEqual(["Story 2", "Story 4", "Story 3"]);
    expect(screen.getAllByText("December 30, 2026", { selector: "p > time" }).map((date) => date.parentElement?.textContent)).toEqual(["December 30, 2026, 3 publishers", "December 30, 2026"]);
    fireEvent.click(button("Past 4 weeks"));
    expect(titles()).toContain("Story 1");
  });

  it("starts from the reader's last visit", async () => {
    localStorage.setItem(VISIT_KEY, "2026-12-12");
    render(await CalendarHome());
    expect(screen.getByRole("heading", { name: "You were last here 21 days ago" })).toBeTruthy();
    expect(button("Since my last visit").getAttribute("aria-pressed")).toBe("true");
    expect(titles()).toContain("Story 1");
  });

  it.each([["yesterday", "2027-01-01"], ["a week ago", "2026-12-26"], ["months ago", "2026-10-01"]])("does not count days for a visit %s", async (_, last) => {
    localStorage.setItem(VISIT_KEY, last);
    render(await CalendarHome());
    expect(screen.queryByRole("button", { name: "Since my last visit" })).toBeNull();
  });

  it("says when a period had nothing", async () => {
    m.calendar.mockImplementation(async (range: DateRange, today: string) => ({ calendar: makeCalendar(range, today, [STORIES[0]]), error: null }));
    render(await CalendarHome());
    expect(screen.getByText(/No stories in that time/)).toBeTruthy();
  });
});

describe("adding it to a calendar app", () => {
  it("gives links for the chosen role and rhythm", async () => {
    render(await CalendarHome());
    const apple = () => screen.getByRole("link", { name: "Apple Calendar" }).getAttribute("href");
    expect(apple()).toMatch(/^webcal:.*\/engineer-daily\.ics$/);
    expect(screen.getByRole("link", { name: "Apple Calendar" }).getAttribute("target")).toBeNull();
    fireEvent.click(button("Fridays only"));
    fireEvent.click(within(screen.getByRole("group", { name: "Calendar for" })).getByRole("button", { name: "Tech lead" }));
    expect(apple()).toMatch(/\/tech-lead-weekly\.ics$/);
  });

  const get = (feed: string) => feeds.GET(new Request("https://x.dev"), { params: Promise.resolve({ feed }) });

  it("serves one file per feed and nothing else", async () => {
    expect(feeds.dynamicParams).toBe(false);
    expect(feeds.generateStaticParams()).toHaveLength(8);
    const response = await get("engineer-daily.ics");
    expect([response.status, response.headers.get("content-type")]).toEqual([200, "text/calendar; charset=utf-8"]);
    expect(await response.text()).toContain("SUMMARY:AI news: Story 4");
    expect((await get("boss-daily.ics")).status).toBe(404);
  });

  it("fails during an outage, so calendar apps keep the entries they have", async () => {
    m.calendar.mockImplementation(async (range: DateRange, today: string) => ({ calendar: makeCalendar(range, today, []), error: "password wrong" }));
    const response = await get("engineer-daily.ics");
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("password");
  });
});

describe("a month", () => {
  it("shows the whole month with its neighbours", async () => {
    render(await MonthPage(params("2026-12")));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("AI news in December 2026");
    const days = within(screen.getByRole("list", { name: "Days" })).getAllByRole("listitem");
    expect([days.length, days[0].style.gridColumnStart]).toEqual([31, "3"]);
    const links = () => within(screen.getByRole("navigation", { name: "Months" })).getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links()).toEqual(["/calendar", "/calendar/2027-01"]);
    expect(screen.queryByText(/Been away/)).toBeNull();
    cleanup();
    render(await MonthPage(params("2027-01")));
    expect(links()).toEqual(["/calendar/2026-12", "/calendar"]);
  });

  it("does not exist before the site or in the future", async () => {
    expect(month.generateStaticParams()).toEqual([]);
    for (const value of ["2026-11", "2027-02", "nope"]) {
      await expect(MonthPage(params(value))).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await month.generateMetadata(params(value))).toMatchObject({ robots: { index: false } });
    }
    expect(await month.generateMetadata(params("2026-12"))).toMatchObject({ title: "AI news calendar for December 2026", alternates: { canonical: "/calendar/2026-12" } });
  });
});

describe("the calendar on the home page", () => {
  const data = (): CalendarData => makeCalendar({ from: "2026-12-15", to: TODAY }, TODAY, STORIES);

  it("tears earlier days away on arrival, and tears or lays a sheet when the reader moves", () => {
    const { container } = render(<HeroCalendar calendar={data()} />);
    expect(container.querySelectorAll(".sheet-arrive[aria-hidden=true]")).toHaveLength(2);
    fireEvent.click(button("← Day before"));
    expect(heading()).toBe("Story 2");
    expect([container.querySelector(".sheet-lay") !== null, container.querySelector(".sheet-tear")]).toEqual([true, null]);
    fireEvent.click(button("Day after →"));
    expect(heading()).toBe("Story 4");
    const torn = container.querySelector(".sheet-tear")!;
    expect([torn.getAttribute("aria-hidden"), torn.hasAttribute("inert")]).toEqual(["true", true]);
    fireEvent.animationEnd(torn);
    expect(container.querySelector(".sheet-tear")).toBeNull();
  });

  it("is there when it has news, and the page stands without it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const home = async () => renderToStaticMarkup(await HomePage());
    expect(await home()).toContain("For engineers, the one to know");
    expect(m.calendar).toHaveBeenCalledWith({ from: "2026-12-27", to: TODAY }, TODAY);
    m.calendar.mockImplementation(async (range: DateRange, today: string) => ({ calendar: makeCalendar(range, today, []), error: "down" }));
    const bare = await home();
    expect(bare).not.toContain("the one to know");
    expect(bare).toContain('href="/calendar"');
  });

  it("says when a role has nothing for the chosen day", () => {
    const calendar = data();
    // Only possible while a page is open and the reader changes role.
    calendar.days = calendar.days.map((day) => (day.date === "2026-12-30" ? { ...day, picks: { ...day.picks, manager: [] } } : day));
    render(<HeroCalendar calendar={calendar} />);
    fireEvent.click(button("← Day before"));
    fireEvent.click(button("Manager"));
    expect(screen.getByText("No stories for this day yet.")).toBeTruthy();
    expect(button("← Day before")).toHaveProperty("disabled", true);
  });
});
