// @vitest-environment jsdom

import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CommandPalette } from "@/components/CommandPalette";
import type { SearchItem } from "@/lib/search-index";

const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const results: SearchItem[] = [
  {
    id: "writing:evals",
    kind: "writing",
    href: "/blog/evals",
    title: "Evals that hold up",
    description: "A reviewed field note.",
    label: "Eval-First AI Engineering",
    keywords: ["regression"],
  },
  {
    id: "daily:2026-08-25",
    kind: "daily",
    href: "/daily/2026-08-25",
    title: "AI Daily Brief — August 25",
    description: "The changes worth knowing today.",
    label: "August 25, 2026",
    keywords: ["models"],
  },
  {
    id: "topic:rag",
    kind: "topic",
    href: "/topics/rag",
    title: "RAG systems",
    description: "A topic hub for production retrieval.",
    label: "Topic hub",
    keywords: ["embeddings", "retrieval"],
  },
  {
    id: "concept:hybrid-search",
    kind: "concept",
    href: "/ai/concepts/hybrid-search",
    title: "Hybrid search",
    description: "A reviewed handbook reference.",
    label: "Handbook concept",
    keywords: ["ranking"],
  },
];

function successfulFetch() {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: async () => results,
  });
}

const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("CommandPalette", () => {
  it("names the shortcut key on this keyboard", () => {
    const platform = vi.spyOn(navigator, "platform", "get");
    for (const [value, key] of [["MacIntel", "\u2318"], ["Win32", "Ctrl"], ["Linux x86_64", "Ctrl"]]) {
      platform.mockReturnValue(value);
      render(React.createElement(CommandPalette));
      expect(document.querySelector(".kbd")?.textContent, value).toBe(key);
      cleanup();
    }
    platform.mockRestore();
  });

  it("loads lazily and navigates a non-blog result using its supplied href", async () => {
    const fetchMock = successfulFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(React.createElement(CommandPalette));

    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Search Engineerious" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/search");

    const dailyTitle = await screen.findByText("AI Daily Brief — August 25");
    fireEvent.click(dailyTitle);

    expect(router.push).toHaveBeenCalledWith("/daily/2026-08-25");

    fireEvent.click(screen.getByRole("button", { name: "Search Engineerious" }));
    expect(screen.getAllByRole("option")).toHaveLength(results.length);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("filters title, description, label, and hidden keywords", async () => {
    vi.stubGlobal("fetch", successfulFetch());
    render(React.createElement(CommandPalette));
    fireEvent.click(screen.getByRole("button", { name: "Search Engineerious" }));
    await screen.findByText("RAG systems");

    fireEvent.change(screen.getByRole("combobox", { name: "Search Engineerious" }), {
      target: { value: "embeddings" },
    });

    expect(screen.getByText("RAG systems")).toBeTruthy();
    expect(screen.queryByText("Evals that hold up")).toBeNull();
    expect(screen.getByText("1 of 4")).toBeTruthy();
  });

  it("draws at most fifty results and says how many there are", async () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ ...results[0], id: `story:${i}`, kind: "story", title: `Robot story ${i}` }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => many }));
    render(React.createElement(CommandPalette));
    fireEvent.click(screen.getByRole("button", { name: "Search Engineerious" }));
    await screen.findByText("Robot story 0");
    expect(screen.getAllByRole("option")).toHaveLength(50);
    expect(screen.getByText("First 50 of 120")).toBeTruthy();
  });

  it("labels and opens a handbook result at its real AI detail route", async () => {
    vi.stubGlobal("fetch", successfulFetch());
    render(React.createElement(CommandPalette));
    fireEvent.click(screen.getByRole("button", { name: "Search Engineerious" }));

    const title = await screen.findByText("Hybrid search");
    expect(screen.getByText("Concept, Handbook concept")).toBeTruthy();
    fireEvent.click(title);

    expect(router.push).toHaveBeenCalledWith("/ai/concepts/hybrid-search");
  });

  it("supports arrows and Enter while keeping focus trapped and restorable", async () => {
    vi.stubGlobal("fetch", successfulFetch());
    render(React.createElement(CommandPalette));
    const trigger = screen.getByRole("button", { name: "Search Engineerious" });
    trigger.focus();
    fireEvent.click(trigger);
    await screen.findByText("AI Daily Brief — August 25");

    const input = screen.getByRole("combobox", { name: "Search Engineerious" });
    await waitFor(() => expect(document.activeElement).toBe(input));

    fireEvent.keyDown(input, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input.getAttribute("aria-activedescendant")).toContain("option-1");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(router.push).toHaveBeenCalledWith("/daily/2026-08-25");

    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("reports load failures truthfully and restores focus after Escape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "unavailable" }) }),
    );
    render(React.createElement(CommandPalette));
    const trigger = screen.getByRole("button", { name: "Search Engineerious" });
    document.body.focus();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });

    expect(
      await screen.findByText("Search is unavailable right now. Close this panel and try again."),
    ).toBeTruthy();
    const input = screen.getByRole("combobox", { name: "Search Engineerious" });
    fireEvent.keyDown(input, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("keeps the highlighted result in view, within the list, and follows the mouse", async () => {
    vi.stubGlobal("fetch", successfulFetch());
    render(React.createElement(CommandPalette));
    fireEvent.click(screen.getByRole("button", { name: "Search Engineerious" }));
    await screen.findByText("RAG systems");
    const input = screen.getByRole("combobox");
    const selected = () => screen.getAllByRole("option").findIndex((option) => option.getAttribute("aria-selected") === "true");

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(selected()).toBe(0);
    for (let i = 0; i < 6; i += 1) fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(selected()).toBe(3);
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getAllByRole("option")[3]);
    fireEvent.mouseMove(screen.getAllByRole("option")[1]);
    expect(selected()).toBe(1);
  });

  it("says when nothing matches, and Enter then does nothing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [{ ...results[0], label: "" }] }));
    render(React.createElement(CommandPalette));
    fireEvent.click(screen.getByRole("button", { name: "Search Engineerious" }));
    expect(screen.getByRole("status").textContent).toBe("Loading search index…");
    expect((await screen.findByRole("option")).textContent).toBe("Evals that hold upWriting");

    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "zebra" } });
    expect(screen.getByRole("status").textContent).toBe("Nothing matches “zebra”.");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect([input.getAttribute("aria-expanded"), input.getAttribute("aria-controls"), input.getAttribute("aria-activedescendant")]).toEqual(["false", null, null]);
    for (const key of ["ArrowDown", "Enter", "a"]) fireEvent.keyDown(input, { key });
    expect(router.push).not.toHaveBeenCalled();
  });

  it("opens with / outside a text field only, and toggles with ⌘K", async () => {
    vi.stubGlobal("fetch", successfulFetch());
    render(React.createElement("div", null, React.createElement("textarea"), React.createElement(CommandPalette)));
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "/" });
    for (const key of ["k", "Escape"]) fireEvent.keyDown(document, { key });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.keyDown(document.body, { key: "/" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(document, { key: "K", metaKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("tries again after a failure, even one that arrives once closed", async () => {
    let fail: (error: Error) => void = () => undefined;
    const fetchMock = successfulFetch().mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    vi.stubGlobal("fetch", fetchMock);
    render(React.createElement(CommandPalette));
    const trigger = screen.getByRole("button", { name: "Search Engineerious" });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await act(async () => fail(new Error("offline")));

    fireEvent.click(trigger);
    expect(screen.getByRole("status").textContent).toBe("Loading search index…");
    expect(await screen.findByText("RAG systems")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns focus to the search button when the earlier element is gone, and leaves other Tabs alone", async () => {
    vi.stubGlobal("fetch", successfulFetch());
    const before = document.body.appendChild(document.createElement("button"));
    render(React.createElement(CommandPalette));
    before.focus();
    fireEvent.keyDown(before, { key: "/" });
    const close = screen.getByRole("button", { name: "Close" });
    close.focus();
    fireEvent.keyDown(close, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    before.remove();
    fireEvent.click(close);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Search Engineerious" })));
  });

  it("leaves an address with an anchor to the browser", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [{ ...results[0], href: "#project-7" }] }));
    render(React.createElement(CommandPalette));
    fireEvent.click(screen.getByRole("button", { name: "Search Engineerious" }));
    fireEvent.click(await screen.findByRole("option"));
    expect(window.location.hash).toBe("#project-7");
    expect(router.push).not.toHaveBeenCalled();
  });
});
