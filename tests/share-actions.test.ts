// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ShareActions } from "@/components/ShareActions";

const props = {
  title: "A reviewed AI brief",
  text: "What changed & why it matters.",
  url: "https://engineerious.com/daily/2026-08-25",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("ShareActions", () => {
  it("uses the native share sheet when the browser provides one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share, clipboard: { writeText: vi.fn() } });
    render(React.createElement(ShareActions, props));

    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(share).toHaveBeenCalledWith(props));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Shared."));
  });

  it("copies the permanent URL when native sharing is unavailable or fails", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(React.createElement(ShareActions, props));

    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(props.url));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Link copied."));
  });

  it("provides encoded email, LinkedIn, and X links without shortening the permalink", () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn() } });
    render(React.createElement(ShareActions, props));

    const email = screen.getByRole("link", { name: "Share by email" }).getAttribute("href");
    expect(email).toContain(encodeURIComponent(props.title));
    expect(email).toContain(encodeURIComponent(props.url));

    const linkedin = new URL(
      screen.getByRole("link", { name: /Share on LinkedIn/ }).getAttribute("href")!,
    );
    expect(linkedin.searchParams.get("url")).toBe(props.url);

    const x = new URL(screen.getByRole("link", { name: /Share on X/ }).getAttribute("href")!);
    expect(x.searchParams.get("url")).toBe(props.url);
    expect(x.searchParams.get("text")).toContain(props.title);
  });

  it("submits the permalink and title to Hacker News and Reddit", () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn() } });
    render(React.createElement(ShareActions, props));

    const hn = new URL(screen.getByRole("link", { name: /Share on Hacker News/ }).getAttribute("href")!);
    expect(hn.origin + hn.pathname).toBe("https://news.ycombinator.com/submitlink");
    expect(hn.searchParams.get("u")).toBe(props.url);
    expect(hn.searchParams.get("t")).toBe(props.title);

    const reddit = new URL(screen.getByRole("link", { name: /Share on Reddit/ }).getAttribute("href")!);
    expect(reddit.origin + reddit.pathname).toBe("https://www.reddit.com/submit");
    expect(reddit.searchParams.get("url")).toBe(props.url);
    expect(reddit.searchParams.get("title")).toBe(props.title);
  });

  it("reports a closed share sheet, and copies when the sheet itself fails", async () => {
    const share = vi.fn().mockRejectedValueOnce(new DOMException("closed", "AbortError"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share, clipboard: { writeText } });
    render(React.createElement(ShareActions, props));
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    await screen.findByText("Share canceled.");
    expect(writeText).not.toHaveBeenCalled();
    for (const cause of [new DOMException("no", "NotAllowedError"), new Error("no")]) {
      share.mockRejectedValueOnce(cause);
      fireEvent.click(screen.getByRole("button", { name: "Share" }));
      await screen.findByText("Link copied.");
    }
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it("falls back to a text selection, and says so when nothing works", async () => {
    const execCommand = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false).mockImplementationOnce(() => { throw new Error("no"); });
    Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
    render(React.createElement(ShareActions, props));
    const copy = async (navigator: object, message: string) => {
      vi.stubGlobal("navigator", navigator);
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      await screen.findByText(message);
      expect(document.querySelector("textarea")).toBeNull();
    };
    await copy({}, "Link copied.");
    await copy({ clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } }, "Copy failed.");
    await copy({}, "Copy failed.");
    expect(execCommand).toHaveBeenCalledTimes(3);
    Reflect.deleteProperty(document, "execCommand");
  });
});
