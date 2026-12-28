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
import { NEW_READER, readReader, togglePunch, updateReader } from "@/lib/reader";
import { VISIT_KEY } from "@/lib/visits";
import { makeCalendar, makeCalendarStory as story } from "@/tests/calendar-fixtures";

const NOW = new Date("2027-01-02T12:00:00Z");
const TODAY = "2027-01-02";
const STORIES = [
  story(1, "2026-12-15", { topics: ["policy"], weight: 8 }),
  story(2, "2026-12-30", { topics: ["models"], weight: 5, publishers: 3, notes: { engineers: "Note for engineers.", leaders: "Note for leaders." }, explained: true }),
  story(3, "2026-12-30", { topics: ["business"], weight: 4, explained: true }),
  story(4, "2027-01-01", { topics: ["tools"], weight: 4 }),
];
const scrolled = vi.fn();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const heading = () => screen.getAllByRole("heading", { level: 2 })[0].textContent;
const params = (value: string) => ({ params: Promise.resolve({ month: value }) });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  updateReader(() => NEW_READER);
  // jsdom has no layout, so it does not have this.
  Element.prototype.scrollIntoView = scrolled;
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
    // Weeks before the first story are left out.
    expect(within(screen.getByRole("list", { name: "Days" })).getAllByRole("listitem")).toHaveLength(21);
    expect(document.querySelector("[data-feed-state=ok] [data-today]")?.textContent).toBe("January 2, 20272Today");
    // At the last day the button stays in reach of the keyboard but does nothing.
    expect(button("Day after").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button("Day after"));
    expect(heading()).toBe("Story 4");
    expect(metadata.alternates).toEqual({ canonical: "/calendar" });
  });

  it("opens the day a reader picks, and puts it in the address", async () => {
    await open();
    fireEvent.click(button(/^December 30, 2026/));
    expect(window.location.hash).toBe("#2026-12-30");
    // On a phone the sheet is below the month.
    expect(scrolled.mock.contexts).toEqual([document.getElementById("day-sheet")]);
    expect(heading()).toBe("Story 2");
    const sheet = within(document.querySelector<HTMLElement>("#day-sheet")!);
    expect(sheet.getByText("Note for engineers.")).toBeTruthy();
    expect(sheet.getByText("AI-generated")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Also that day" })).getByRole("link").getAttribute("href")).toBe("/news/story-3-01234567");
    fireEvent.click(button("Day before"));
    expect([window.location.hash, heading()]).toEqual(["#2026-12-15", "Story 1"]);
    expect(button("Day before").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button("Day after"));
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

  it("marks a day the reader has read", async () => {
    updateReader((reader) => togglePunch(reader, { date: "2026-12-30", role: "curious" }));
    await open();
    expect(button("December 30, 2026: Story 2, marked as read")).toBeTruthy();
  });

  it("says which day is today, and whether it is read", async () => {
    m.calendar.mockImplementation(async (range: DateRange, today: string) => ({ calendar: makeCalendar(range, today, [story(9, TODAY)]), error: null }));
    await open();
    expect(button("January 2, 2027, today: Story 9")).toBeTruthy();
    expect(screen.getByText("Today's news, updated through the day")).toBeTruthy();
    fireEvent.click(button("Mark day as read"));
    expect(button("January 2, 2027, today: Story 9, marked as read").textContent).toContain("Today, Read");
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
  const week = () => within(screen.getByRole("list", { name: "Past week" }));

  it("opens the newest day, then any other day of the week", () => {
    const { container } = render(<HeroCalendar calendar={data()} />);
    expect(heading()).toBe("Story 4");
    expect(screen.getByText("Headline as published. Reported by 1 publisher")).toBeTruthy();
    // Nothing has changed yet, so nothing moves and nothing is announced.
    expect([container.querySelector(".swap"), screen.getByRole("status").textContent]).toEqual([null, ""]);
    expect(week().getAllByRole("listitem")).toHaveLength(7);
    fireEvent.click(week().getByRole("button", { name: /^December 30, 2026/ }));
    expect([heading(), screen.getByRole("status").textContent]).toEqual(["Story 2", "December 30, 2026: Story 2"]);
    expect(container.querySelector(".swap")).not.toBeNull();
    expect(screen.getByText("Reported by 3 publishers")).toBeTruthy();
    expect(week().getByText("January 2, 2027: no stories")).toBeTruthy();
  });

  it("uses the reader's own date, and hides a tomorrow that has no news", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    vi.setSystemTime(new Date("2027-01-02T03:00:00Z"));
    render(<HeroCalendar calendar={data()} />);
    expect(week().getAllByRole("listitem").at(-1)?.textContent).toBe("Today1");
    expect(screen.getByText(/^Today's news/)).toBeTruthy();
    vi.unstubAllEnvs();
  });

  it("turns with a swipe across, not with a scroll or a tap", () => {
    const { container } = render(<HeroCalendar calendar={data()} />);
    const swipe = (across: number, down = 0) => {
      const sheet = container.querySelector(".sheet")!;
      fireEvent.touchStart(sheet, { touches: [{ clientX: 200, clientY: 200 }] });
      fireEvent.touchEnd(sheet, { changedTouches: [{ clientX: 200 + across, clientY: 200 + down }] });
      return heading();
    };
    expect([swipe(-120), swipe(10), swipe(120, 100), swipe(120), swipe(120), swipe(120), swipe(-120)]).toEqual(["Story 4", "Story 4", "Story 4", "Story 2", "Story 1", "Story 1", "Story 2"]);
  });

  it("marks a day as read, and takes the mark back", () => {
    render(<HeroCalendar calendar={data()} />);
    fireEvent.click(button("Mark day as read"));
    expect(readReader().punched).toEqual([{ date: "2027-01-01", role: "engineer" }]);
    expect(button("Day marked as read").getAttribute("aria-pressed")).toBe("true");
    expect(button("January 1, 2027: Story 4, marked as read")).toBeTruthy();
    fireEvent.click(button("Day marked as read"));
    expect(readReader()).toEqual(NEW_READER);
  });

  it("says when the browser will not keep a mark", () => {
    render(<HeroCalendar calendar={data()} />);
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    fireEvent.click(button("Mark day as read"));
    expect(screen.getByRole("alert").textContent).toContain("blocks storage");
    write.mockRestore();
  });

  it("is there when it has news, and the page stands without it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const home = async () => renderToStaticMarkup(await HomePage());
    expect(await home()).toContain("For engineers, the one to know");
    expect(m.calendar).toHaveBeenCalledWith({ from: "2026-12-26", to: TODAY }, TODAY);
    m.calendar.mockImplementation(async (range: DateRange, today: string) => ({ calendar: makeCalendar(range, today, []), error: "down" }));
    const bare = await home();
    expect(bare).not.toContain("the one to know");
    expect(bare).toContain('href="/calendar#subscribe"');
  });

  it("says when a role has nothing for the chosen day", () => {
    const calendar = data();
    // Only possible while a page is open and the reader changes role.
    calendar.days = calendar.days.map((day) => (day.date === "2026-12-30" ? { ...day, picks: { ...day.picks, manager: [] } } : day));
    render(<HeroCalendar calendar={calendar} />);
    fireEvent.click(week().getByRole("button", { name: /^December 30, 2026/ }));
    fireEvent.click(button("Manager"));
    expect(screen.getByText("No stories for this day yet.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("December 30, 2026: no stories");
  });
});
