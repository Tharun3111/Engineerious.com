// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DigestQueue,
  PendingItemsQueue,
  PublishedBriefs,
  RepurposeQueue,
  SubmissionsQueue,
  type ReviewReport,
} from "@/components/AdminQueue";
import { AiCurationQueue } from "@/components/AiCurationQueue";
import { NewsletterQueue, SubscriberDeliveryQueue } from "@/components/NewsletterQueue";
import type { Digest, Item, Post, RepurposeJob, Submission } from "@/db/schema";
import type { CuratedAiAdminRecord } from "@/lib/curated-ai-queries";
import type { NewsletterQueueRecord } from "@/lib/newsletter-queries";
import type { SubscriberDeliveryRecord } from "@/lib/subscriber-queries";

const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchMock = vi.fn();
const at = new Date("2026-08-25T12:00:00.000Z");

const reply = (body: unknown, status = 200) => Response.json(body, { status, statusText: status === 200 ? "OK" : "Bad Gateway" });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const sent = (call = 0) => [fetchMock.mock.calls[call][0], JSON.parse(fetchMock.mock.calls[call][1].body)];
const settled = () => waitFor(() => expect(router.refresh).toHaveBeenCalled());

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset().mockImplementation(async () => reply({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const item = (overrides: Partial<Item> = {}) =>
  ({ id: 7, type: "news", title: "Feed item", url: "https://example.com/a", source: "External", score: 1, firstSeen: at, publishedAt: at, ...overrides }) as Item;
const job = (overrides: Partial<RepurposeJob> = {}) =>
  ({ id: 3, postSlug: "a-post", platform: "linkedin", status: "pending_review", draft: "First line", publishedUrl: null, error: null, ...overrides }) as RepurposeJob;
const submission = (overrides: Partial<Submission> = {}) =>
  ({ id: 5, type: "news", title: "A tip", url: "https://example.com/tip", note: null, submitterEmail: null, status: "pending", createdAt: at, ...overrides }) as Submission;

describe("feed items waiting for approval", () => {
  it("says when nothing is waiting", () => {
    render(<PendingItemsQueue items={[]} />);
    expect(screen.getByText(/Nothing awaiting moderation/)).toBeTruthy();
  });

  it.each([["Approve", "approve"], ["Reject", "reject"]])("%s sends the decision, then refreshes", async (name, action) => {
    render(<PendingItemsQueue items={[item()]} />);
    click(name);
    await settled();
    expect(sent()).toEqual(["/api/admin/items", { id: 7, action }]);
  });

  it("locks both buttons while a decision is on its way", async () => {
    let answer: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    render(<PendingItemsQueue items={[item()]} />);
    click("Approve");
    expect(button("Approve").disabled).toBe(true);
    expect(button("Reject").disabled).toBe(true);
    click("Approve");
    expect(fetchMock).toHaveBeenCalledOnce();
    await act(async () => answer(reply({ ok: true })));
    await waitFor(() => expect(button("Approve").disabled).toBe(false));
  });

  it("shows the server's reason, and clears it on the next try", async () => {
    fetchMock.mockResolvedValueOnce(reply({ error: "Already decided." }, 409));
    render(<PendingItemsQueue items={[item()]} />);
    click("Reject");
    await screen.findByText("Already decided.");
    expect(router.refresh).not.toHaveBeenCalled();
    click("Reject");
    await settled();
    expect(screen.queryByText("Already decided.")).toBeNull();
  });

  it("falls back to the status when the reply is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 502, statusText: "Bad Gateway" }));
    render(<PendingItemsQueue items={[item()]} />);
    click("Approve");
    await screen.findByText("502 Bad Gateway");
  });
});

describe("social drafts", () => {
  it("says when there are none", () => {
    render(<RepurposeQueue jobs={[]} />);
    expect(screen.getByText(/No drafts yet/)).toBeTruthy();
  });

  it.each([
    ["Approve copy", { id: 3, action: "approve", draft: "Edited" }],
    ["Save edits", { id: 3, action: "save", draft: "Edited" }],
    ["Reject", { id: 3, action: "reject" }],
  ])("%s sends the edited copy", async (name, body) => {
    render(<RepurposeQueue jobs={[job({ error: "Last draft was too long" })]} />);
    expect(screen.getByText("Last draft was too long")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Edited" } });
    click(name);
    await settled();
    expect(sent()).toEqual(["/api/admin/repurpose", body]);
  });

  it("shows a failed decision", async () => {
    fetchMock.mockResolvedValue(reply({ error: "Already published." }, 409));
    render(<RepurposeQueue jobs={[job()]} />);
    click("Approve copy");
    await screen.findByText("Already published.");
  });

  it.each(["approved", "scheduled"] as const)("keeps %s copy read-only but lets it be rejected", async (status) => {
    render(<RepurposeQueue jobs={[job({ status })]} />);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).readOnly).toBe(true);
    expect(screen.queryByRole("button", { name: "Approve copy" })).toBeNull();
    expect(screen.queryByText(/has not posted it/) !== null).toBe(status === "approved");
    click("Reject");
    await settled();
    expect(sent()[1]).toEqual({ id: 3, action: "reject" });
  });

  it("offers no actions on published copy", () => {
    render(<RepurposeQueue jobs={[job({ status: "published", publishedUrl: " https://example.com/post " })]} />);
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByRole("link", { name: /view post/ }).getAttribute("href")).toBe("https://example.com/post");
  });
});

describe("reader submissions", () => {
  it("says when there are none", () => {
    render(<SubmissionsQueue submissions={[]} />);
    expect(screen.getByText(/No community submissions/)).toBeTruthy();
  });

  it.each([["Accept", "accept"], ["Reject", "reject"]])("%s sends the decision", async (name, action) => {
    render(<SubmissionsQueue submissions={[submission({ note: "Worth a look", submitterEmail: "reader@example.com" })]} />);
    expect(screen.getByText("Worth a look")).toBeTruthy();
    expect(screen.getByText(/reader@example.com/)).toBeTruthy();
    click(name);
    await settled();
    expect(sent()).toEqual(["/api/admin/submissions", { id: 5, action }]);
  });

  it("shows a failed decision", async () => {
    fetchMock.mockResolvedValue(reply({ error: "Already decided." }, 409));
    render(<SubmissionsQueue submissions={[submission()]} />);
    click("Accept");
    await screen.findByText("Already decided.");
  });
});

describe("briefs that published by themselves", () => {
  it("says when there are none", () => {
    render(<PublishedBriefs briefs={[]} />);
    expect(screen.getByText(/No AI-written briefs/)).toBeTruthy();
  });

  it("takes one down, or says why not", async () => {
    render(<PublishedBriefs briefs={[{ id: 4, date: "2026-08-24", title: "A day" }]} />);
    click("Take down the brief for 2026-08-24");
    await settled();
    expect(sent()).toEqual(["/api/admin/digests", { id: 4, action: "take_down" }]);
    fetchMock.mockResolvedValue(reply({ error: "Moved on." }, 409));
    click("Take down the brief for 2026-08-24");
    expect((await screen.findByRole("alert")).textContent).toBe("Moved on.");
  });
});

describe("older digests", () => {
  const clean: ReviewReport = { groundingViolations: [], voiceViolations: [], overallVerdict: "Reads well", readsAsGenericAiContent: false };
  const digest = (reviewReport: ReviewReport | null, overrides: Partial<Digest> = {}) =>
    ({ id: 9, date: "2026-08-25", reviewReport, emailHtml: null, ...overrides }) as Digest;
  const post = (overrides: Partial<Post> = {}) => ({ title: "Digest post", ...overrides }) as Post;

  it("says when there are none", () => {
    render(<DigestQueue rows={[]} />);
    expect(screen.getByText(/No digests awaiting review/)).toBeTruthy();
  });

  it.each([["Approve & publish", "approve"], ["Reject", "reject"]])("%s sends the decision", async (name, action) => {
    render(<DigestQueue rows={[{ digest: digest(clean), post: post() }]} />);
    expect(screen.getByText("no flags")).toBeTruthy();
    click(name);
    await settled();
    expect(sent()).toEqual(["/api/admin/digests", { id: 9, action }]);
  });

  const flag = { quote: "a claim", issue: "no source" };
  it.each([
    ["not reviewed", null, post()],
    ["1 review flag", { ...clean, groundingViolations: [flag] }, post()],
    ["2 review flags", { ...clean, groundingViolations: [flag], voiceViolations: [flag] }, post()],
    ["no flags", { ...clean, readsAsGenericAiContent: true }, post()],
    ["no flags", clean, null],
  ])("blocks publishing, but not rejecting: %s", (label, review, row) => {
    render(<DigestQueue rows={[{ digest: digest(review), post: row }]} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(button("Approve & publish").disabled).toBe(true);
    expect(button("Reject").disabled).toBe(false);
  });

  it("opens and closes the whole draft", () => {
    const full = post({
      dek: "A summary line",
      tldr: "The short version",
      keyFacts: ["Fact one"],
      relevantTickers: ["ABC", "XYZ"],
      diagram: { type: "flow", title: "How it works", steps: [{ label: "Start", detail: "Then go" }] } as unknown as Post["diagram"],
      body: "The whole body",
    });
    const review = { ...clean, readsAsGenericAiContent: true, groundingViolations: [flag], voiceViolations: [{ quote: "we", issue: "wrong voice" }] };
    render(<DigestQueue rows={[{ digest: digest(review, { emailHtml: "<b>hi</b>" }), post: full }]} />);
    expect(screen.queryByText("The whole body")).toBeNull();
    click("Review full draft");
    for (const text of ["Reads well", /generic AI content/, /no source/, /wrong voice/, "The short version", /Fact one/, "ABC, XYZ", /How it works/, "Then go", "The whole body", "<b>hi</b>"]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    click("Hide full draft");
    expect(screen.queryByText("The whole body")).toBeNull();
  });

  it.each([
    ["no post at all", null],
    ["empty lists", post({ keyFacts: [], relevantTickers: [] })],
  ])("opens a draft with %s", (_name, row) => {
    render(<DigestQueue rows={[{ digest: digest(null), post: row }]} />);
    click("Review full draft");
    expect(button("Hide full draft")).toBeTruthy();
    expect(screen.queryByText("Tickers:")).toBeNull();
    expect(document.querySelectorAll("li li")).toHaveLength(0);
  });

  it("shows a failed decision", async () => {
    fetchMock.mockResolvedValue(reply({ error: "Moved on." }, 409));
    render(<DigestQueue rows={[{ digest: digest(clean), post: post() }]} />);
    click("Reject");
    await screen.findByText("Moved on.");
  });
});

describe("curated AI items", () => {
  const record = (overrides: Partial<CuratedAiAdminRecord> = {}): CuratedAiAdminRecord => ({
    id: 17, type: "news", title: "Raw title", url: "https://example.com/release", summary: "Raw summary", aiNote: null,
    source: "Example", sourceSlug: "example", score: 8.2, firstSeen: at.toISOString(), publishedAt: null,
    expectedSourceVersion: "0".repeat(64), expectedCurationVersion: null, signal: null, hasCuratedState: false, curationError: null,
    ...overrides,
  });
  const curated = (topicSlugs: string[] = ["rag"]) =>
    record({
      hasCuratedState: true,
      expectedCurationVersion: "1".repeat(64),
      signal: { title: "Kept title", summary: "Kept summary", category: "infrastructure", topicSlugs, whyItMatters: "Kept reason", curatedBy: "Editor", curatedAt: at.toISOString() } as unknown as CuratedAiAdminRecord["signal"],
    });
  const form = () => document.querySelector("form")!;
  const alerts = () => screen.queryAllByRole("alert").map((node) => node.textContent);

  it("says when there are none", () => {
    render(<AiCurationQueue items={[]} />);
    expect(screen.getByText(/No approved AI items/)).toBeTruthy();
  });

  it("publishes exactly what the reviewer wrote", async () => {
    let answer: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    render(<AiCurationQueue items={[record({ summary: null })]} />);
    fireEvent.change(screen.getByLabelText("Reviewed title"), { target: { value: "Better title" } });
    fireEvent.change(screen.getByLabelText("Reviewed summary"), { target: { value: "Better summary" } });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "infrastructure" } });
    fireEvent.change(screen.getByLabelText("Why it matters"), { target: { value: "A reason" } });
    fireEvent.click(screen.getByLabelText("RAG"));
    fireEvent.click(screen.getByLabelText("MCP"));
    fireEvent.click(screen.getByLabelText("RAG"));
    fireEvent.submit(form());
    expect(button("Publishing…").disabled).toBe(true);
    fireEvent.submit(form()); // A second Enter while the first is on its way.
    await act(async () => answer(reply({ ok: true })));
    await settled();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(sent()).toEqual(["/api/admin/curated-ai", {
      id: 17, action: "publish", expectedSourceVersion: "0".repeat(64), title: "Better title", summary: "Better summary",
      category: "infrastructure", topicSlugs: ["mcp"], whyItMatters: "A reason",
    }]);
  });

  it("refuses to publish without a category or from an unsafe link", () => {
    const { rerender } = render(<AiCurationQueue items={[record()]} />);
    fireEvent.submit(form());
    expect(alerts()).toContain("Choose a category before publishing.");
    rerender(<AiCurationQueue items={[record({ id: 18, url: "javascript:alert(1)" })]} />);
    fireEvent.submit(form());
    expect(alerts()).toContain("This legacy item has an unsafe source URL and cannot be published.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starts a revision from the last reviewed copy", () => {
    render(<AiCurationQueue items={[{ ...curated(), hasCuratedState: false }]} />);
    expect((screen.getByLabelText("Reviewed title") as HTMLInputElement).value).toBe("Kept title");
    expect((screen.getByLabelText("RAG") as HTMLInputElement).checked).toBe(true);
  });

  it("does nothing when unpublishing is not confirmed", () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    render(<AiCurationQueue items={[curated([])]} />);
    expect(screen.getByText(/topics: none/)).toBeTruthy();
    click("Unpublish curated snapshot");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["the server's reason", () => reply({ error: "Changed since you loaded it." }, 409), "Changed since you loaded it."],
    ["the status of a reply that is not JSON", () => new Response("<html>", { status: 502, statusText: "Bad Gateway" }), "502 Bad Gateway"],
  ])("shows %s", async (_name, answer, message) => {
    fetchMock.mockResolvedValue(answer());
    render(<AiCurationQueue items={[record({ hasCuratedState: true, curationError: "Saved copy is damaged." })]} />);
    expect(alerts()).toContain("Saved copy is damaged.");
    click("Unpublish curated snapshot");
    await waitFor(() => expect(alerts()).toContain(message));
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("newsletters", () => {
  const newsletter = (overrides: Partial<NewsletterQueueRecord> = {}): NewsletterQueueRecord => ({
    id: 8, date: "2026-08-25", publishedAt: at.toISOString(), dailyTitle: "Daily Brief", newsletterStatus: "draft",
    newsletterSubject: "Subject", emailHtml: "<p>Hi</p>", newsletterVersion: 2, newsletterApprovedAt: null, newsletterApprovedBy: null,
    newsletterBroadcastId: null, newsletterClaimedAt: null, newsletterError: null, emailSentAt: null, ...overrides,
  });
  const show = (overrides: Partial<NewsletterQueueRecord> = {}) => render(<NewsletterQueue newsletters={[newsletter(overrides)]} />);
  const actions = () => screen.queryAllByRole("button").map((node) => node.textContent);

  it("says when there are none, and warns beside a partial list", () => {
    const { rerender } = render(<NewsletterQueue newsletters={[]} />);
    expect(screen.getByText(/No published structured Daily Brief/)).toBeTruthy();
    rerender(<NewsletterQueue newsletters={[newsletter()]} error="Some rows failed" />);
    expect(screen.getByRole("alert").textContent).toBe("Some rows failed");
  });

  it("saves a changed subject with the version it was read at", async () => {
    show();
    expect(button("Save subject").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: " " } });
    expect(button("Save subject").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "New" } });
    expect(screen.getByText("3/200 characters · unsaved")).toBeTruthy();
    expect(button("Approve newsletter").disabled).toBe(true);
    click("Save subject");
    expect(button("Saving…").disabled).toBe(true);
    await screen.findByText("Subject saved.");
    expect(sent()).toEqual(["/api/admin/newsletters", { id: 8, action: "save", expectedVersion: 2, subject: "New" }]);
  });

  it.each([
    ["Approve newsletter", "approve", { newsletterStatus: "draft" }, /Any later edit/],
    ["Send newsletter", "send", { newsletterStatus: "approved" }, /can't be undone/],
    ["Reopen draft", "reopen", { newsletterStatus: "failed" }, /removes the current approval/],
  ] as const)("%s asks first, and sends only after a yes", async (name, action, overrides, question) => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    show(overrides);
    click(name);
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(question));
    expect(fetchMock).not.toHaveBeenCalled();
    click(name);
    await settled();
    expect(sent()[1]).toEqual({ id: 8, action, expectedVersion: 2 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("says when a repeated action was already done", async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, idempotent: true }));
    show({ newsletterStatus: "queued", newsletterBroadcastId: "b1" });
    click("Reconcile provider");
    await screen.findByText("Provider status reconciled; it was already current.");
  });

  it.each([
    ["queued", { newsletterBroadcastId: "b1" }, ["Reconcile provider"]],
    ["queued", {}, []],
    ["sending", { newsletterBroadcastId: "b1" }, ["Reconcile provider"]],
    ["sending", {}, []],
    ["approved", { newsletterBroadcastId: "b1" }, ["Send newsletter", "Reconcile provider"]],
    ["approved", {}, ["Send newsletter", "Reopen draft"]],
    ["failed", { newsletterBroadcastId: "b1" }, []],
    ["sent", { newsletterBroadcastId: "b1", emailSentAt: "2026-08-25T13:00:00.000Z" }, []],
  ] as const)("offers only safe actions when %s %j", (newsletterStatus, overrides, expected) => {
    show({ newsletterStatus, ...overrides });
    expect(actions()).toEqual(expected);
  });

  it("names the approver, and copes with one that is missing", () => {
    const approved = { newsletterStatus: "approved", newsletterApprovedAt: "2026-08-25T13:00:00.000Z" } as const;
    const { unmount } = show({ ...approved, newsletterApprovedBy: "Editor" });
    expect(screen.getByText(/^Editor · Aug 25, 2026/)).toBeTruthy();
    unmount();
    show(approved);
    expect(screen.getByText(/^Reviewer · Aug 25, 2026/)).toBeTruthy();
  });

  it("blocks approval when the subject or preview is missing", () => {
    show({ newsletterSubject: null, emailHtml: null, newsletterError: "Provider said no" });
    expect((screen.getByLabelText("Subject") as HTMLInputElement).value).toBe("");
    expect(screen.getByText("Provider said no")).toBeTruthy();
    expect(screen.getByText(/preview is missing/)).toBeTruthy();
    expect(button("Approve newsletter").disabled).toBe(true);
  });

  it.each([
    ["a newer version", () => reply({ error: "Changed.", currentVersion: 4 }, 409), "Changed. Current revision: 4."],
    ["a reply that is not JSON", () => new Response("<html>", { status: 502 }), "Newsletter action failed."],
    ["a refusal inside a normal reply", () => reply({ ok: false }), "Newsletter action failed."],
  ])("explains %s", async (_name, answer, message) => {
    fetchMock.mockResolvedValue(answer());
    show();
    click("Approve newsletter");
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("subscribers missing from the email service", () => {
  const subscriber = (id: number, resendSyncError: string | null = null): SubscriberDeliveryRecord =>
    ({ id, email: `reader${id}@example.com`, subscribedAt: at.toISOString(), resendSyncAttemptedAt: null, resendSyncError }) as SubscriberDeliveryRecord;

  it("says when all are ready", () => {
    render(<SubscriberDeliveryQueue subscribers={[]} total={0} />);
    expect(screen.getByText(/All active captured subscribers are synced/)).toBeTruthy();
  });

  it("counts them, and says when more are waiting", () => {
    const { rerender } = render(<SubscriberDeliveryQueue subscribers={[subscriber(1, "Timed out")]} total={1} />);
    expect(screen.getByText(/^1 active captured subscriber is missing/)).toBeTruthy();
    expect(screen.getByText("Contact sync: Timed out")).toBeTruthy();
    expect(screen.queryByText(/^Showing/)).toBeNull();
    rerender(<SubscriberDeliveryQueue subscribers={[subscriber(1)]} total={3} />);
    expect(screen.getByText(/^3 active captured subscribers are missing/)).toBeTruthy();
    expect(screen.getByText(/^Showing 1 of 3/)).toBeTruthy();
  });

  it("retries only after a yes", async () => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    render(<SubscriberDeliveryQueue subscribers={[subscriber(1)]} total={1} />);
    click("Retry contact sync");
    expect(fetchMock).not.toHaveBeenCalled();
    click("Retry contact sync");
    expect(button("Retrying…").disabled).toBe(true);
    await screen.findByText("Contact synced for delivery.");
    expect(sent()).toEqual(["/api/admin/subscribers", { action: "retry_sync", id: 1 }]);
  });

  it.each([
    ["the server's reason", () => reply({ error: "Opted out." }, 409), "Opted out."],
    ["a reply that is not JSON", () => new Response("<html>", { status: 502 }), "Contact sync failed. Check provider setup and try again."],
    ["a refusal inside a normal reply", () => reply({ ok: false }), "Contact sync failed. Check provider setup and try again."],
  ])("explains %s", async (_name, answer, message) => {
    fetchMock.mockResolvedValue(answer());
    render(<SubscriberDeliveryQueue subscribers={[subscriber(1)]} total={1} />);
    click("Retry contact sync");
    expect((await screen.findByRole("alert")).textContent).toBe(message);
  });
});
