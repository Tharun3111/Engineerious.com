// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ refresh: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));

import { DailyEdition, readingTime } from "@/components/DailyEdition";
import { Explanation } from "@/components/Explanation";
import { ExplanationControls } from "@/components/ExplanationControls";
import { ReportProblem } from "@/components/ReportProblem";
import type { OpenReport } from "@/lib/explanation-queries";
import { toExplanationView } from "@/lib/explanations";
import { makeContent, makeCoverage, makeEdition, makeEntry, makeExplanation, makeStory } from "@/tests/explanation-fixtures";

beforeEach(() => vi.stubGlobal("fetch", m.fetch));
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("an explanation", () => {
  it("is labelled, speaks to each reader, and credits its sources", () => {
    const story = makeStory(1, { coverage: [makeCoverage(1), makeCoverage(2)] });
    const html = renderToStaticMarkup(<Explanation explanation={makeExplanation(story)} />);
    for (const text of ["AI-generated", "No person checked it first", "the 2 reports", "In plain words", "For engineers", "For leaders", "Try this: ", 'href="https://outlet2.dev/a"', "/editorial-standards#ai-explanations"]) {
      expect(html).toContain(text);
    }
  });

  it("drops the suggestion when there is none, and counts one report", () => {
    const html = renderToStaticMarkup(<Explanation explanation={makeExplanation(makeStory(), { tryThis: null })} />);
    expect(html).not.toContain("Try this");
    expect(html).toContain("headline and short excerpt of the report named at the end, not the full article.");
  });

  it("escapes model output", () => {
    const html = renderToStaticMarkup(<Explanation explanation={makeExplanation(makeStory(), { whatHappened: "<img src=x onerror=1>" })} />);
    expect(html).not.toContain("<img");
  });

  it("is withdrawn when a report it cites leaves the story", () => {
    const story = makeStory(1, { coverage: [makeCoverage(1), makeCoverage(2)] });
    expect(toExplanationView(makeContent({ sourceIds: [2, 1] }), "now", story)).toMatchObject({ updatedAt: "now", sources: [{ id: 2 }, { id: 1 }] });
    expect(toExplanationView(makeContent({ sourceIds: [1, 3] }), "now", story)).toBeNull();
  });
});

describe("the automatic edition", () => {
  it("says who wrote it and links every story", () => {
    const html = renderToStaticMarkup(<DailyEdition edition={makeEdition()} shareUrl="https://x.dev/daily/2026-12-24" />);
    expect(html).toContain('data-feed-state="ok"');
    expect(html).toContain("AI news for December 24, 2026");
    expect(html).toContain("AI wrote these summaries");
    expect(html.match(/What it means for you/g)).toHaveLength(3);
    expect(html).toContain("See the source");
    expect(html).not.toMatch(/approved|verified/i);
  });

  it("does not claim AI wrote a list of headlines", () => {
    const several = makeStory(1, { excerpt: null, coverage: [makeCoverage(1), makeCoverage(2)] });
    const html = renderToStaticMarkup(<DailyEdition edition={makeEdition({ stories: [{ story: several, explanation: null }, makeEntry(2, false)] })} shareUrl="x" />);
    expect(html).not.toContain("AI-generated");
    expect(html).toContain("Summaries were not available");
    expect(html).toContain("Excerpt 2. <span");
    expect(html).toContain("See all 2 reports");
  });

  it("states a reading time that matches what is shown", () => {
    expect(readingTime(makeEdition({ stories: [makeEntry(1)] }))).toBe("1 story, about 1 minute to read");
    const long = { story: makeStory(2, { excerpt: "word ".repeat(660) }), explanation: null };
    expect(readingTime(makeEdition({ stories: [long, { story: makeStory(3, { excerpt: null }), explanation: null }] }))).toBe("2 stories, about 3 minutes to read");
  });
});

describe("reporting a problem", () => {
  const send = () => {
    render(<ReportProblem about={{ storyId: 7 }} />);
    fireEvent.click(screen.getByLabelText("Something here is wrong"));
    fireEvent.change(screen.getByRole("textbox", { name: /Details/ }), { target: { value: "Wrong year" } });
    fireEvent.submit(screen.getByRole("button", { name: "Send report" }).closest("form")!);
  };

  it("sends the choice and confirms", async () => {
    let release!: (response: Response) => void;
    m.fetch.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    send();
    expect((screen.getByRole("button", { name: "Sending…" }) as HTMLButtonElement).disabled).toBe(true);
    release(new Response('{"ok":true}'));
    expect((await screen.findByRole("status")).textContent).toContain("Report sent.");
    expect(JSON.parse(m.fetch.mock.calls[0][1].body)).toEqual({ storyId: 7, reason: "wrong", note: "Wrong year", company: "" });
  });

  it.each([
    [() => Promise.resolve(new Response('{"error":"Try again later."}', { status: 429 })), "Try again later."],
    [() => Promise.resolve(new Response("<html>", { status: 500 })), "Your report could not be sent."],
    [() => Promise.reject(new Error("offline")), "Your report could not be sent."],
  ])("keeps the form and offers another way on failure %#", async (respond, text) => {
    m.fetch.mockImplementationOnce(respond);
    send();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(text);
    expect(alert.querySelector("a")?.getAttribute("href")).toBe("/corrections");
    expect((screen.getByRole("textbox", { name: /Details/ }) as HTMLTextAreaElement).value).toBe("Wrong year");
  });

  it("sends the same draft once more after a failure", async () => {
    m.fetch.mockClear();
    m.fetch.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Response('{"ok":true}'));
    send();
    await screen.findByRole("alert");
    const button = screen.getByRole("button", { name: "Send report" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect((await screen.findByRole("status")).textContent).toContain("Report sent.");
    expect(m.fetch).toHaveBeenCalledTimes(2);
    expect(m.fetch.mock.calls[1][1].body).toBe(m.fetch.mock.calls[0][1].body);
  });
});

describe("admin controls", () => {
  const reports: OpenReport[] = [
    { id: 5, title: "Story A", href: "/news/a", reason: "wrong", note: "No.", createdAt: new Date() },
    { id: 6, title: "Story B", href: "/papers/2612.00001", reason: "retired", note: null, createdAt: new Date() },
  ];
  const body = () => JSON.parse(m.fetch.mock.lastCall![1].body);

  it("switches AI text and closes reports", async () => {
    m.fetch.mockImplementation(async () => new Response("{}"));
    const { rerender } = render(<ExplanationControls enabled reports={reports} />);
    expect(screen.getByText("retired")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Turn off everywhere" }));
    await waitFor(() => expect(m.refresh).toHaveBeenCalledTimes(1));
    expect(body()).toEqual({ action: "switch", enabled: false });
    await waitFor(() => expect((screen.getByRole("button", { name: "Close the report on Story A" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Close the report on Story A" }));
    await waitFor(() => expect(m.refresh).toHaveBeenCalledTimes(2));
    expect(body()).toEqual({ action: "resolve", reportId: 5 });
    rerender(<ExplanationControls enabled={false} reports={[]} />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Turn on" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(body()).toEqual({ action: "switch", enabled: true }));
    expect(screen.getByText("No open reports.")).toBeTruthy();
  });

  it.each([
    [() => Promise.resolve(new Response('{"error":"No such open report"}', { status: 404 })), "No such open report"],
    [() => Promise.resolve(new Response("<html>", { status: 500, statusText: "Oops" })), "500 Oops"],
    [() => Promise.reject("gone"), "gone"],
  ])("reports failure %#", async (respond, text) => {
    m.fetch.mockImplementationOnce(respond);
    render(<ExplanationControls enabled reports={reports} />);
    fireEvent.click(screen.getByRole("button", { name: "Close the report on Story B" }));
    expect((await screen.findByRole("alert")).textContent).toBe(text);
    expect(m.refresh).not.toHaveBeenCalled();
  });
});
