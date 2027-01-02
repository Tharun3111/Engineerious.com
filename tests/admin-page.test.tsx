import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { factualContentHash, myTakeContentHash } from "@/lib/daily-brief";
import { makeDailyBrief } from "@/tests/daily-fixtures";

const m = vi.hoisted(() => ({
  digests: vi.fn(), curated: vi.fn(), reports: vi.fn(), post: vi.fn(), stories: vi.fn(), llm: vi.fn(), delivery: vi.fn(), parse: vi.fn(),
  archive: vi.fn(), password: vi.fn(), editor: vi.fn(), legacy: vi.fn(), counts: vi.fn(async (): Promise<unknown> => ({ active: 12, joinedThisWeek: 3 })),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ authorization: m.password() }) }));
vi.mock("@/lib/queries", () => ({
  getPendingDigests: m.digests,
  getPendingItems: async () => ({ items: [], error: null }),
  getRepurposeQueue: async () => ({ jobs: [], error: null }),
  getSubmissions: async () => ({ submissions: [], error: null }),
}));
vi.mock("@/lib/daily-queries", () => ({ getDailyBriefArchive: m.archive }));
vi.mock("@/lib/curated-ai-queries", () => ({ getCuratedAiAdminQueue: m.curated }));
vi.mock("@/lib/newsletter-queries", () => ({ getNewsletterQueue: async () => ({ newsletters: [], error: null }) }));
vi.mock("@/lib/subscriber-queries", () => ({ getSubscriberDeliveryQueue: async () => ({ subscribers: [], total: 0, error: null }), getSubscriberCounts: m.counts }));
vi.mock("@/lib/story-queries", () => ({ getAdminStories: m.stories }));
vi.mock("@/lib/explanation-queries", () => ({ getOpenReports: m.reports }));
vi.mock("@/lib/content/sync", () => ({ getPostRow: m.post }));
vi.mock("@/lib/llm", () => ({ llmConfigured: m.llm }));
vi.mock("@/lib/resend", () => ({ newsletterDeliveryConfigured: m.delivery }));
vi.mock("@/lib/daily-brief", async (original) => {
  const actual = await original<typeof import("@/lib/daily-brief")>();
  return { ...actual, parseDailyBriefDraft: m.parse.mockImplementation(actual.parseDailyBriefDraft) };
});
vi.mock("@/components/DailyDigestEditor", () => ({ DailyDigestEditor: (props: unknown) => (m.editor(props), "[editor]") }));
vi.mock("@/components/AdminQueue", async (original) => ({
  ...(await original<typeof import("@/components/AdminQueue")>()),
  DigestQueue: (props: unknown) => (m.legacy(props), "[legacy]"),
}));

import AdminPage from "@/app/admin/page";
import { env } from "@/lib/env";

const at = new Date("2026-08-25T10:00:00Z");
const draft = makeDailyBrief({ myTake: "A take." });
const digest = (overrides: Record<string, unknown> = {}) => ({
  id: 1, date: "2026-08-25", status: "pending_review", draftVersion: 2, updatedAt: at, dailyDraft: draft, blogPostSlug: null,
  reviewReport: null, reviewedContentHash: null, reviewedAt: null,
  myTakeConfirmedAt: null, myTakeConfirmedBy: null, myTakeConfirmedHash: null, ...overrides,
});
const html = async (story?: string | string[]) => renderToStaticMarkup(await AdminPage({ searchParams: Promise.resolve({ story }) }));
const record = (call = 0) => m.editor.mock.calls[call][0].record;

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(env, { adminPassword: "s3cret" });
  m.password.mockReturnValue("Bearer s3cret");
  m.digests.mockResolvedValue({ digests: [], error: null });
  m.archive.mockResolvedValue({ briefs: [], error: null });
  m.curated.mockResolvedValue({ items: [], error: null });
  m.stories.mockResolvedValue({ stories: [], error: null });
  m.reports.mockResolvedValue({ reports: [], enabled: true, error: null });
});

describe("admin page", () => {
  it("reads nothing without the password, even if the outer check is bypassed", async () => {
    m.password.mockReturnValue("Bearer wrong");
    await expect(html()).rejects.toThrow("not found");
    expect(m.digests).not.toHaveBeenCalled();
    expect(m.counts).not.toHaveBeenCalled();
  });

  it("has a clear empty state and says what is not set up", async () => {
    const page = await html();
    expect(page).toContain("No Daily Briefs are waiting for you.");
    expect(page).toContain("llm: not configured");
    expect(page).toContain("newsletter delivery: not configured");
    expect(page).not.toContain('role="alert"');
    expect(page).not.toContain("Legacy digest recovery");
    expect(page).toContain("12 active, 3 joined in the last 7 days");
    m.counts.mockResolvedValueOnce(null);
    expect(await html()).toContain("The numbers could not load.");
  });

  it("lists only the briefs nobody read, and says why others were held", async () => {
    const entry = (digestId: number, reviewed: boolean, title: string) => ({ digestId, date: "2026-08-24", publishedAt: at, reviewed, brief: makeDailyBrief({ title }) });
    m.archive.mockResolvedValue({ briefs: [entry(1, true, "By a person"), entry(2, false, "By AI")], error: null });
    m.digests.mockResolvedValue({ digests: [digest({ error: "Only 2 passed." })], error: null });
    const page = await html();
    expect(page).toContain("2026-08-24: By AI");
    expect(page).not.toContain("By a person");
    expect(page).toContain("Why it was held: Only 2 passed.");
  });

  it("offers a hide button for each published story", async () => {
    m.llm.mockReturnValueOnce(true);
    m.delivery.mockReturnValueOnce(true);
    m.stories.mockResolvedValue({
      stories: [{ id: 3, slug: "s-01234567", title: "Shown story", publisherCount: 2, hidden: false, explanation: null }], error: null,
    });
    const page = await html();
    expect(page).toContain("Shown story");
    expect(page).toMatch(/<button[^>]*>Hide/);
    expect(page).toContain("llm: configured");
    expect(page).toContain("newsletter delivery: configured");
  });

  it("trusts a review or a take only while it matches the current draft", async () => {
    const report = { groundingViolations: [], voiceViolations: [], overallVerdict: "Clean", readsAsGenericAiContent: false };
    m.digests.mockResolvedValue({
      digests: [
        digest({
          reviewReport: report, reviewedContentHash: factualContentHash(draft), reviewedAt: at,
          myTakeConfirmedAt: at, myTakeConfirmedBy: "Reviewer", myTakeConfirmedHash: myTakeContentHash(draft.myTake),
        }),
        digest({ id: 2, reviewReport: { broken: true }, reviewedContentHash: "old", myTakeConfirmedAt: at, myTakeConfirmedBy: "Reviewer", myTakeConfirmedHash: "old" }),
        digest({ id: 3, myTakeConfirmedAt: at }),
        digest({ id: 4 }),
      ],
      error: null,
    });
    await html();
    expect(record(0)).toMatchObject({ reviewReport: report, reviewCurrent: true, myTakeConfirmed: true, reviewedAt: at.toISOString(), myTakeConfirmedAt: at.toISOString() });
    expect(record(1)).toMatchObject({ reviewReport: null, reviewCurrent: false, myTakeConfirmed: false, reviewedAt: null });
    expect(record(2).myTakeConfirmed).toBe(false);
    expect(record(3)).toMatchObject({ myTakeConfirmed: false, myTakeConfirmedAt: null });
  });

  it("names a broken draft instead of failing the page", async () => {
    m.digests.mockResolvedValue({ digests: [digest({ id: 9, dailyDraft: { nope: true } })], error: null });
    expect(await html()).toContain("Digest #9 has an invalid structured draft");
    m.parse.mockImplementationOnce(() => { throw "odd"; });
    expect(await html()).toContain("invalid structured draft: odd");
    expect(m.editor).not.toHaveBeenCalled();
  });

  it("pairs older digests with their post, when they have one", async () => {
    m.post.mockResolvedValue({ slug: "p" });
    m.digests.mockResolvedValue({
      digests: [digest({ dailyDraft: null, blogPostSlug: "p" }), digest({ id: 2, dailyDraft: null })], error: null,
    });
    expect(await html()).toContain("Legacy digest recovery");
    expect(m.legacy.mock.calls[0][0].rows.map((row: { post: unknown }) => row.post)).toEqual([{ slug: "p" }, null]);
    expect(m.post).toHaveBeenCalledTimes(1);
  });

  it("searches stories, and says when none match", async () => {
    expect(await html()).toContain("No stories in the last 30 days.");
    const page = await html("quokka");
    expect(m.stories).toHaveBeenLastCalledWith("quokka");
    expect(page).toContain('value="quokka"');
    expect(page).toContain("No story matches that search.");
    await html(["a", "b"]);
    expect(m.stories).toHaveBeenLastCalledWith("");
  });

  it("shows the AI text switch only when its true state is known", async () => {
    expect(await html()).toContain("Turn off everywhere");
    m.reports.mockResolvedValue({ reports: [], enabled: false, error: "reports down" });
    const page = await html();
    expect(page).toContain("reports down");
    expect(page).not.toMatch(/Turn (on|off)/);
  });

  it("shows the first load error", async () => {
    m.stories.mockResolvedValue({ stories: [], error: "stories down" });
    expect(await html()).toMatch(/role="alert"[^>]*>stories down/);
  });
});
