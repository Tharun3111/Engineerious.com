// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DailyDigestEditor } from "@/components/DailyDigestEditor";
import type { DailyBriefDraft } from "@/lib/daily-brief";
import { makeDailyBrief } from "@/tests/daily-fixtures";

const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchMock = vi.fn();
const clean = { groundingViolations: [], voiceViolations: [], overallVerdict: "Clean", readsAsGenericAiContent: false };

type Props = Parameters<typeof DailyDigestEditor>[0]["record"];
function editor(overrides: Partial<Props> = {}, draft: Partial<DailyBriefDraft> = {}) {
  render(
    <DailyDigestEditor
      record={{
        id: 7,
        date: "2026-08-25",
        status: "pending_review",
        draftVersion: 3,
        draft: makeDailyBrief({
          toolOfTheDay: { name: "T", whatItIs: "W", whenToUse: "U", sourceUrls: ["https://example.com/t"] },
          ...draft,
        }),
        reviewReport: clean,
        reviewCurrent: true,
        myTakeConfirmed: true,
        reviewedAt: null,
        myTakeConfirmedAt: null,
        ...overrides,
      }}
    />,
  );
}
const reply = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status, statusText: "Status" }),
  );
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const sent = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body);

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  router.refresh.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("editing", () => {
  it("saves every story field exactly as typed", async () => {
    editor();
    const story = within(screen.getAllByRole("group")[0]);
    fireEvent.change(story.getByLabelText("Category"), { target: { value: "agents" } });
    type(story.getByLabelText("Source label"), "Label");
    type(story.getByLabelText("Headline"), "Head");
    type(story.getByLabelText("What happened"), "Happened");
    type(story.getByLabelText("Why it matters"), "Matters");
    type(story.getByLabelText("For engineers"), "Engineers");
    type(story.getByLabelText("Source URLs"), " https://a.dev \n\nhttps://b.dev");
    type(screen.getByLabelText("Summary"), "New summary");
    type(screen.getByLabelText("Your observation"), "My view");

    reply({ ok: true, draftVersion: 4 });
    fireEvent.click(button("Save changes"));
    await screen.findByText("Changes saved.");

    expect(sent()).toMatchObject({ id: 7, action: "save", expectedVersion: 3 });
    expect(sent().draft).toMatchObject({ summary: "New summary", myTake: "My view" });
    expect(sent().draft.stories[0]).toMatchObject({
      category: "agents",
      sourceLabel: "Label",
      headline: "Head",
      whatHappened: "Happened",
      whyItMatters: "Matters",
      forEngineers: "Engineers",
      sourceUrls: ["https://a.dev", "https://b.dev"],
    });
    expect(screen.getByText(/revision 4/)).toBeTruthy();
    expect(screen.getByText("review required")).toBeTruthy();
    expect(screen.getByText("take unconfirmed")).toBeTruthy();
  });

  it("reorders and removes stories", async () => {
    editor();
    fireEvent.click(screen.getAllByRole("button", { name: "Down" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Up" })[2]);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    reply({ ok: true });
    fireEvent.click(button("Save changes"));
    await screen.findByText("Changes saved.");
    expect(sent().draft.stories.map((s: { id: string }) => s.id)).toEqual(["story-framework", "story-business"]);
  });

  it("edits every optional module", async () => {
    editor();
    const group = (name: string) => within(screen.getByRole("group", { name }));
    type(group("One thing to learn").getByLabelText("Title"), "L1");
    type(group("One thing to learn").getByLabelText("Explanation"), "L2");
    type(group("One thing to learn").getByLabelText("Source URLs"), "https://l.dev");
    type(group("Model to know").getByLabelText("Model name"), "M1");
    type(group("Model to know").getByLabelText("Model size"), "7B");
    type(group("Model to know").getByLabelText("Context window"), "  ");
    type(group("Model to know").getByLabelText("License"), "MIT");
    type(group("Model to know").getByLabelText("What it does"), "M2");
    type(group("Model to know").getByLabelText("Why it is interesting"), "M3");
    type(group("Model to know").getByLabelText("Source URLs"), "https://m.dev");
    const tool = group("Tool or framework of the day");
    type(tool.getByLabelText("Name"), "T1");
    type(tool.getByLabelText("What it is"), "T2");
    type(tool.getByLabelText("When to use it"), "T3");
    type(tool.getByLabelText("Source URLs"), "https://t.dev");
    type(group("Paper worth knowing").getByLabelText("Title"), "P1");
    type(group("Paper worth knowing").getByLabelText("Takeaway"), "P2");
    type(group("Paper worth knowing").getByLabelText("Source URLs"), "https://p.dev");

    reply({ ok: true });
    fireEvent.click(button("Save changes"));
    await screen.findByText("Changes saved.");
    expect(sent().draft).toMatchObject({
      oneThingToLearn: { title: "L1", explanation: "L2", sourceUrls: ["https://l.dev"] },
      modelToKnow: {
        name: "M1", modelSize: "7B", contextWindow: null, license: "MIT",
        whatItDoes: "M2", whyInteresting: "M3", sourceUrls: ["https://m.dev"],
      },
      toolOfTheDay: { name: "T1", whatItIs: "T2", whenToUse: "T3", sourceUrls: ["https://t.dev"] },
      paperWorthKnowing: { title: "P1", takeaway: "P2", sourceUrls: ["https://p.dev"] },
    });
  });

  it("removes each module and adds it back empty", () => {
    editor();
    for (const [remove, add, group] of [
      ["Remove learning module", "Add one thing to learn", "One thing to learn"],
      ["Remove model module", "Add model to know", "Model to know"],
      ["Remove tool module", "Add tool or framework", "Tool or framework of the day"],
      ["Remove paper module", "Add paper worth knowing", "Paper worth knowing"],
    ]) {
      fireEvent.click(button(remove));
      expect(screen.queryByRole("group", { name: group })).toBeNull();
      fireEvent.click(button(add));
      const fields = within(screen.getByRole("group", { name: group })).getAllByRole("textbox") as HTMLInputElement[];
      expect(fields.every((field) => field.value === "")).toBe(true);
    }
  });
});

describe("server actions", () => {
  it("adopts the draft and state the server returns", async () => {
    editor({ reviewReport: null, reviewCurrent: false, myTakeConfirmed: false });
    expect(screen.getByText("No review has been stored for this revision.")).toBeTruthy();
    type(screen.getByLabelText("Your observation"), " trimmed ");
    reply({ draft: makeDailyBrief({ myTake: "trimmed" }), reviewReport: clean, reviewCurrent: true, myTakeConfirmed: true });
    fireEvent.click(button("Save changes"));
    await screen.findByText("facts reviewed");
    expect((screen.getByLabelText("Your observation") as HTMLTextAreaElement).value).toBe("trimmed");
    expect(button("Publish Daily").disabled).toBe(false);
  });

  it.each([
    ["Run factual review", "Reviewing…", "Review finished.", "review"],
    ["Confirm My Take", "Confirming…", "My Take confirmed for this revision.", "confirm_take"],
    ["Publish Daily", "Publishing…", "Daily Brief published.", "publish"],
  ])("%s shows progress, blocks double submits, and reports success", async (name, busy, done, action) => {
    editor();
    let release!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    fireEvent.click(button(name));
    expect(button(busy).disabled).toBe(true);
    expect(button("Reject").disabled).toBe(true);
    release(new Response("{}"));
    await screen.findByText(done);
    expect(sent().action).toBe(action);
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("shows saving progress and keeps edits when saving fails", async () => {
    editor();
    type(screen.getByLabelText("Your observation"), "Keep me");
    let release!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    fireEvent.click(button("Save changes"));
    expect(button("Saving…").disabled).toBe(true);
    release(new Response(JSON.stringify({ error: "Nope.", blockers: ["A.", "B."] }), { status: 422 }));
    expect((await screen.findByRole("alert")).textContent).toBe("Nope. A. B.");
    expect((screen.getByLabelText("Your observation") as HTMLTextAreaElement).value).toBe("Keep me");
    expect(screen.getByText("unsaved changes")).toBeTruthy();
  });

  it("locks a stale revision and offers a reload", async () => {
    editor();
    reply({ error: "Edited in another session." }, 409);
    fireEvent.click(button("Publish Daily"));
    fireEvent.click(await screen.findByRole("button", { name: "Reload current revision" }));
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(button("Publish Daily").disabled).toBe(true);
  });

  it("falls back to the HTTP status for a non-JSON error, without marking it stale", async () => {
    editor();
    reply("<html>", 409);
    fireEvent.click(button("Publish Daily"));
    expect((await screen.findByRole("alert")).textContent).toBe("409 Status");
    expect(screen.queryByRole("button", { name: "Reload current revision" })).toBeNull();
  });

  it("rejects only after confirmation", async () => {
    editor();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(button("Reject"));
    expect(fetchMock).not.toHaveBeenCalled();
    reply({});
    fireEvent.click(button("Reject"));
    await screen.findByText("Daily Brief rejected.");
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("lists review problems and keeps publishing closed", () => {
    editor({
      reviewReport: {
        ...clean,
        groundingViolations: [{ quote: "Q1", issue: "I1" }],
        voiceViolations: [{ quote: "Q2", issue: "I2" }],
        readsAsGenericAiContent: true,
      },
      reviewedAt: "2026-08-25",
    });
    expect(screen.getByText("I1")).toBeTruthy();
    expect(screen.getByText("I2")).toBeTruthy();
    expect(screen.getByText(/generic AI content/)).toBeTruthy();
    expect(screen.getByText("last reviewed 2026-08-25")).toBeTruthy();
    expect(button("Publish Daily").disabled).toBe(true);
  });
});

describe("evidence", () => {
  it("loads once, then only toggles", async () => {
    editor();
    reply({
      findings: [{ title: "F", summary: "S", sourceUrls: ["https://f.dev"] }, {}],
      coverageNotes: "",
      gatheredItems: { raw: 1 },
      tavilyCreditsUsed: 2,
    });
    fireEvent.click(button("Inspect evidence"));
    expect(button("Loading evidence…")).toBeTruthy();
    await screen.findByText("No coverage notes were stored.");
    expect(screen.getByText("Finding 2")).toBeTruthy();
    expect(screen.getByRole("link", { name: "https://f.dev" })).toBeTruthy();
    fireEvent.click(button("Hide evidence"));
    fireEvent.click(button("Inspect evidence"));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not start a second request while one is running", async () => {
    editor();
    let release!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    const toggle = button("Inspect evidence");
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(fetchMock).toHaveBeenCalledOnce();
    release(new Response(JSON.stringify({ findings: [], coverageNotes: "Notes", gatheredItems: null, tavilyCreditsUsed: 0 })));
    await screen.findByText("Notes");
  });

  it("explains each kind of failure", async () => {
    editor();
    const alert = async (text: string) => waitFor(() => expect(screen.getByRole("alert").textContent).toBe(text));
    const toggle = () => fireEvent.click(button(/Inspect evidence/));
    reply({ error: "Gone." }, 404);
    toggle();
    await alert("Gone.");
    fireEvent.click(button("Hide evidence"));
    reply("oops", 500);
    toggle();
    await alert("Could not load research evidence.");
    fireEvent.click(button("Hide evidence"));
    fetchMock.mockRejectedValueOnce("offline");
    toggle();
    await alert("offline");
  });
});
