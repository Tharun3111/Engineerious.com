import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SCHEMA = "admin_digest_tests";
const TABLES = ["digests", "research_runs", "posts", "items", "submissions", "repurpose_jobs"];
const m = vi.hoisted(() => ({ db: null as unknown, review: vi.fn(), expire: vi.fn(), revalidatePath: vi.fn(), revalidateTag: vi.fn(), submitUrls: vi.fn(), retry: vi.fn() }));
const url = vi.hoisted(() => {
  process.env.ADMIN_PASSWORD = "admin-test";
  const base = process.env.TEST_DATABASE_URL;
  return base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dadmin_digest_tests,public` : "";
});
vi.mock("next/cache", async (original) => ({ ...(await original<typeof import("next/cache")>()), revalidatePath: m.revalidatePath, revalidateTag: m.revalidateTag }));
vi.mock("@/lib/db", async (original) => ({ ...(await original<typeof import("@/lib/db")>()), getDb: () => m.db }));
vi.mock("@/lib/data-cache", async (original) => ({ ...(await original<typeof import("@/lib/data-cache")>()), expireNow: m.expire }));
vi.mock("@/lib/indexnow", () => ({ submitUrls: m.submitUrls }));
vi.mock("@/lib/subscriber-delivery", () => ({ retrySubscriberSync: m.retry }));
vi.mock("@/lib/review", async (original) => ({ ...(await original<typeof import("@/lib/review")>()), reviewDailyBrief: m.review }));

import { GET as evidenceRoute } from "@/app/api/admin/digests/[id]/evidence/route";
import { POST as digestRoute } from "@/app/api/admin/digests/route";
import { POST as repurposeRoute } from "@/app/api/admin/repurpose/route";
import { POST as submissionRoute } from "@/app/api/admin/submissions/route";
import { POST as subscriberRoute } from "@/app/api/admin/subscribers/route";
import { digests, items, posts, repurposeJobs, researchRuns, submissions } from "@/db/schema";
import { collectDailySourceUrls, factualContentHash, myTakeContentHash } from "@/lib/daily-brief";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { raceDatabase } from "@/tests/race-db";

const DATE = "2026-08-25";
const brief = makeDailyBrief();
const clean = { groundingViolations: [], voiceViolations: [], overallVerdict: "Fine", readsAsGenericAiContent: false };
const flagged = { ...clean, groundingViolations: [{ quote: "q", issue: "unsupported" }] };
const finding = { title: "F", summary: "S", sourceUrls: collectDailySourceUrls(brief), category: "research", novelty: "high" };
const reviewed = { reviewReport: clean, reviewedContentHash: factualContentHash(brief) };
const confirmed = { myTakeConfirmedHash: myTakeContentHash(brief.myTake), myTakeConfirmedAt: new Date("2026-08-25T13:00:00Z"), myTakeConfirmedBy: "R" };

type Route = (request: Request) => Promise<Response>;
type Answer = { status: unknown; error?: string; blockers?: unknown; currentVersion?: number };
const post = async (route: Route, body: unknown, headers: Record<string, string> = {}): Promise<Answer> => {
  const response = await route(new Request("https://x.dev/api/admin/x", { method: "POST", headers: { authorization: "Bearer admin-test", "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
  return { status: response.status, ...(await response.json()) };
};

describe.skipIf(!url)("admin decisions", () => {
  const race = raceDatabase(url || "postgresql://localhost/none");
  const { db } = race;
  beforeAll(async () => {
    m.db = db;
    await race.open(SCHEMA, TABLES);
  });
  afterAll(() => race.close(SCHEMA));
  beforeEach(async () => {
    await race.run(`truncate ${TABLES.map((name) => `${SCHEMA}.${name}`).join(", ")}`);
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.review.mockResolvedValue(clean);
  });

  let id = 0;
  const add = async (more: Partial<typeof digests.$inferInsert> = {}, findings: unknown = [finding]) => {
    [{ id }] = await db.insert(digests).values({ date: DATE, status: "pending_review", dailyDraft: brief, draftVersion: 2, ...more }).returning();
    if (findings) await db.insert(researchRuns).values({ digestId: id, date: DATE, findings });
  };
  const set = (values: Partial<typeof digests.$inferInsert>) => db.update(digests).set(values).where(eq(digests.id, id));
  const row = async () => (await db.select().from(digests).where(eq(digests.id, id)))[0];
  const act = (action: string, more: object = {}) => post(digestRoute, { id, action, expectedVersion: 2, ...more });
  const change = (sql: string) => `update ${SCHEMA}.digests set ${sql}`;

  it("answers malformed, oversized and unknown requests plainly", async () => {
    expect(await post(digestRoute, { action: "dance" })).toMatchObject({ status: 400, error: "Invalid digest action." });
    for (const route of [digestRoute, repurposeRoute, submissionRoute, subscriberRoute]) expect((await post(route, {}, { "content-type": "text/plain" })).status).toBe(415);
    id = 1;
    expect(await act("publish")).toMatchObject({ status: 404, error: "Digest not found." });
  });

  describe("saving a draft", () => {
    const save = (draft: object = brief) => act("save", { draft });

    it("is safe to repeat", async () => {
      await add({ ...reviewed, ...confirmed });
      expect(await save()).toMatchObject({ status: "pending_review", ok: true, idempotent: true, reviewCurrent: true, myTakeConfirmed: true, draftVersion: 2 });
    });

    it("is refused without a draft, on another date, or after a decision", async () => {
      await add({ dailyDraft: null });
      expect((await save()).error).toBe("This digest has no structured Daily draft.");
      await set({ dailyDraft: brief });
      expect(await save({ ...brief, date: "2026-08-26" })).toMatchObject({ status: 400, error: expect.stringContaining("does not match digest date") });
      await set({ status: "published" });
      expect(await save()).toMatchObject({ status: 409, error: "Only a pending-review Daily Brief can be edited." });
    });

    it("needs the evidence", async () => {
      await add({}, null);
      expect(await save({ ...brief, title: "New title" })).toMatchObject({ status: 400, error: "No research evidence is stored for this digest." });
    });

    it("loses to an edit saved a moment earlier", async () => {
      await add();
      race.before(/^update "digests"/, change("draft_version = 3"));
      expect(await save({ ...brief, title: "New title" })).toMatchObject({ status: 409, currentVersion: 3, error: expect.stringContaining("current revision 3") });
      await set({ draftVersion: 2 });
      race.before(/^update "digests"/, `delete from ${SCHEMA}.digests`);
      const gone = await save({ ...brief, title: "New title" });
      expect(gone.error).toContain("current revision unknown");
      expect(gone).not.toHaveProperty("currentVersion");
    });
  });

  describe("checking a draft", () => {
    it("stores a clean check once, without paying for it again", async () => {
      await add(confirmed);
      expect(await act("review")).toMatchObject({ ok: true, reviewCurrent: true, myTakeConfirmed: true, blockers: [] });
      expect(await row()).toMatchObject({ ...reviewed, reviewedBy: null, error: null });
      expect(await act("review")).toMatchObject({ ok: true, idempotent: true });
      expect(m.review).toHaveBeenCalledOnce();
    });

    it("stores what stands in the way", async () => {
      await add();
      m.review.mockResolvedValue(flagged);
      const result = await act("review");
      expect(result).toMatchObject({ ok: true, reviewCurrent: false, myTakeConfirmed: false });
      expect(result.blockers).toHaveLength(1);
      expect(await row()).toMatchObject({ reviewReport: flagged, reviewedContentHash: null, error: "editorial review blockers remain" });
    });

    it("is refused after a decision, on an old revision, or on a broken draft", async () => {
      await add({ dailyDraft: { broken: true } });
      expect((await act("review", { expectedVersion: 1 })).error).toContain("Reload before reviewing.");
      expect((await act("review")).status).toBe(409);
      await set({ status: "rejected" });
      expect((await act("review")).error).toBe("Only a pending-review Daily Brief can be reviewed.");
      expect(m.review).not.toHaveBeenCalled();
    });

    it("reports a failed check, and never attaches one to a newer draft", async () => {
      await add();
      m.review.mockRejectedValueOnce(new Error("model unavailable"));
      expect(await act("review")).toMatchObject({ status: 502, error: "model unavailable" });
      race.before(/^update "digests"/, change("draft_version = 3"));
      expect((await act("review")).error).toContain("The review was not attached.");
      expect((await row()).reviewReport).toBeNull();
    });
  });

  describe("confirming the editor's take", () => {
    it("records who and when, once", async () => {
      await add(reviewed);
      expect(await act("confirm_take")).toMatchObject({ ok: true, myTakeConfirmed: true, reviewCurrent: true });
      const { myTakeConfirmedAt, myTakeConfirmedBy } = await row();
      expect([Boolean(myTakeConfirmedAt), Boolean(myTakeConfirmedBy)]).toEqual([true, true]);
      expect(await act("confirm_take")).toMatchObject({ ok: true, idempotent: true });
      expect((await row()).myTakeConfirmedAt).toEqual(myTakeConfirmedAt);
    });

    it("is refused after a decision, on an old revision, or when a newer draft lands", async () => {
      await add();
      expect((await act("confirm_take", { expectedVersion: 1 })).error).toContain("Reload before confirming My Take.");
      race.before(/^update "digests"/, change("draft_version = 3"));
      expect((await act("confirm_take")).currentVersion).toBe(3);
      await set({ status: "published" });
      expect((await act("confirm_take")).error).toContain("can have My Take confirmed");
    });
  });

  describe("publishing", () => {
    const ready = { ...reviewed, ...confirmed };

    it("publishes the checked revision and tells search engines", async () => {
      await add(ready);
      expect(await act("publish")).toMatchObject({ ok: true, status: "published", emailSent: false });
      expect(await row()).toMatchObject({ status: "published", dailyPublished: brief });
      expect(m.expire).toHaveBeenCalledWith(["daily-briefs"], expect.arrayContaining([`/daily/${DATE}`, "/rss.xml"]));
      expect(m.submitUrls).toHaveBeenCalledOnce();
      expect(await act("publish")).toMatchObject({ ok: true, idempotent: true });
    });

    it("needs a clean check, a confirmed take, the right date and the current revision", async () => {
      await add({ ...ready, reviewReport: flagged });
      expect((await act("publish")).error).toBe("Resolve the editorial review flags before publishing.");
      await set({ reviewReport: clean });
      expect((await act("publish", { expectedVersion: 1 })).error).toContain("Reload before publishing.");
      await set({ reviewedContentHash: "old" });
      expect((await act("publish")).error).toBe("The current factual revision has not passed review.");
      await set({ ...reviewed, myTakeConfirmedAt: null });
      expect((await act("publish")).error).toBe("The current My Take text has not been explicitly confirmed.");
      await set({ dailyDraft: { ...brief, date: "2026-08-26" } });
      expect((await act("publish")).error).toContain("does not match digest date");
      expect((await row()).dailyPublished).toBeNull();
    });

    it("names what changed while it was publishing", async () => {
      await add(ready);
      for (const [sql, message, restore] of [
        ["status = 'rejected'", "was rejected while publication was waiting", { status: "pending_review" }],
        ["draft_version = 3", "Reload before publishing.", { draftVersion: 2 }],
        ["reviewed_content_hash = null", "lost its integrity check: content not reviewed.", {}],
      ] as const) {
        race.before(/with eligible/, change(sql));
        expect(await act("publish")).toMatchObject({ status: 409, error: expect.stringContaining(message) });
        await set({ ...ready, ...restore });
      }
      race.before(/with eligible/, `delete from ${SCHEMA}.digests`);
      expect(await act("publish")).toMatchObject({ status: 404, error: "Digest no longer exists." });
      expect(m.submitUrls).not.toHaveBeenCalled();
    });
  });

  describe("taking down a brief that published by itself", () => {
    const takeDown = () => post(digestRoute, { id, action: "take_down" });

    it("removes it at once", async () => {
      await add({ status: "published", dailyPublished: { ...brief, myTake: "" }, publishedAt: new Date() });
      expect(await takeDown()).toMatchObject({ ok: true, status: "rejected" });
      expect((await row()).status).toBe("rejected");
      expect(m.expire).toHaveBeenCalledWith(["daily-briefs"], expect.arrayContaining(["/", "/daily", `/daily/${DATE}`]));
      expect(m.submitUrls).not.toHaveBeenCalled();
    });

    it("leaves briefs a person published, and drafts, alone", async () => {
      await add({ status: "published", reviewedBy: "R" });
      expect(await takeDown()).toMatchObject({ status: 409, error: expect.stringContaining("published without review") });
      await set({ status: "pending_review", reviewedBy: null });
      expect((await takeDown()).status).toBe(409);
      expect((await row()).status).toBe("pending_review");
    });
  });

  describe("rejecting", () => {
    it("works with and without a revision", async () => {
      await add();
      expect((await act("reject", { expectedVersion: 1 })).error).toContain("Reload before rejecting.");
      expect(await act("reject")).toMatchObject({ ok: true, status: "rejected" });
      await set({ status: "pending_review" });
      expect(await act("reject", { expectedVersion: undefined })).toMatchObject({ ok: true });
      expect((await row()).status).toBe("rejected");
    });

    it("explains why it could not", async () => {
      await add({ status: "failed" });
      for (const expectedVersion of [undefined, 2]) expect((await act("reject", { expectedVersion })).error).toBe("Digest is not pending review (already actioned?).");
      await set({ status: "pending_review" });
      race.before(/^update "digests"/, change("draft_version = 3"));
      expect(await act("reject")).toMatchObject({ currentVersion: 3, error: expect.stringContaining("Reload before rejecting.") });
      race.before(/^update "digests"/, change("status = 'rejected'"));
      expect(await act("reject", { expectedVersion: 3 })).toMatchObject({ ok: true, idempotent: true });
      await set({ status: "pending_review" });
      race.before(/^update "digests"/, `delete from ${SCHEMA}.digests`);
      expect((await act("reject", { expectedVersion: 3 })).error).toContain("current revision unknown");
    });
  });

  describe("approving a draft from the old writer", () => {
    const approve = () => post(digestRoute, { id, action: "approve" });
    const addPost = (more: object = {}) => db.insert(posts).values({ slug: "old", title: "Old", pillar: "mcp", body: "Words", origin: "ai_generated", ...more });
    const legacy = { dailyDraft: null, blogPostSlug: "old", reviewReport: clean };

    it("publishes the post once", async () => {
      await add(legacy);
      await addPost();
      expect(await approve()).toMatchObject({ ok: true, status: "published", slug: "old", emailSent: false });
      expect((await db.select().from(posts))[0]).toMatchObject({ draft: false, authenticityStatus: "verified", publishedAt: new Date(`${DATE}T12:00:00Z`) });
      expect(m.revalidatePath).toHaveBeenCalledWith(`/archive/${DATE}`);
      expect(await approve()).toMatchObject({ ok: true, idempotent: true, emailSent: false });
      expect(m.submitUrls).toHaveBeenCalledOnce();
    });

    it("is refused for new drafts, decided days, flags, and missing posts", async () => {
      await add();
      expect((await approve()).error).toContain("must use the publish action");
      await set({ ...legacy, status: "rejected" });
      expect((await approve()).error).toContain("not pending review");
      await set({ status: "pending_review", reviewReport: flagged });
      expect((await approve()).error).toContain("Resolve the editorial review flags");
      await set({ reviewReport: clean, blogPostSlug: null });
      expect((await approve()).error).toContain("no associated post");
      await set({ blogPostSlug: "old" });
      expect((await approve()).error).toContain("no longer exists or has no body");
      await addPost({ body: "I tested this in production for a week.", origin: "odd" });
      expect((await approve()).status).toBe(409);
    });

    it("needs readable evidence, and keeps a person's own first-hand words", async () => {
      await add(legacy, [{ broken: true }]);
      await addPost({ origin: "human", dek: "Dek", body: "I tested this in production for a week." });
      expect((await approve()).error).toContain("failed schema validation");
      await db.delete(researchRuns);
      expect(await approve()).toMatchObject({ ok: true });
    });

    it("handles a decision made at the same moment", async () => {
      await add(legacy);
      await addPost();
      race.before(/with eligible/, change("status = 'published', email_sent_at = now()"));
      expect(await approve()).toMatchObject({ ok: true, idempotent: true, emailSent: true, slug: "old" });
      await set({ status: "pending_review" });
      race.before(/with eligible/, `delete from ${SCHEMA}.posts`);
      expect((await approve()).error).toContain("no longer exists or the digest was already actioned");
    });
  });

  it("shows the evidence behind a day, or says it is missing", async () => {
    const open = async (value: string | number) => {
      const response = await evidenceRoute(new Request("https://x.dev", { headers: { authorization: "Bearer admin-test" } }), { params: Promise.resolve({ id: String(value) }) });
      return { status: response.status, ...(await response.json()) };
    };
    expect(await open(1)).toMatchObject({ status: 404, error: "Digest not found." });
    await add({}, null);
    expect((await open(id)).error).toBe("No research evidence is stored for this digest.");
    await db.insert(researchRuns).values({ digestId: id, date: DATE });
    expect(await open(id)).toMatchObject({ status: 200, findings: [], coverageNotes: "", gatheredItems: [], tavilyCreditsUsed: 0 });
  });

  describe("submitted links", () => {
    const add = async (more: object = {}) => (await db.insert(submissions).values({ type: "oss", title: "A tool", url: "https://www.x.dev/tool", ...more }).returning())[0].id;
    const decide = (id: number, action: string) => post(submissionRoute, { id, action });

    it("puts an accepted link on the site once", async () => {
      for (const id of [await add({ note: "Useful" }), await add()]) expect(await decide(id, "accept")).toEqual({ ok: true, status: "accepted" });
      expect(await db.select().from(items)).toMatchObject([{ status: "approved", summary: "Useful", source: "x.dev", sourceSlug: "submission" }]);
      expect((await db.select().from(submissions)).map(({ status }) => status)).toEqual(["accepted", "accepted"]);
    });

    it("rejects, and answers bad requests", async () => {
      const id = await add();
      expect(await decide(id, "reject")).toEqual({ ok: true, status: "rejected" });
      expect((await decide(id + 1000, "accept")).status).toBe(404);
      expect((await decide(id, "maybe")).status).toBe(400);
      expect(await db.select().from(items)).toEqual([]);
    });
  });

  describe("social drafts", () => {
    const add = async (more: Partial<typeof repurposeJobs.$inferInsert> = {}) => (await db.insert(repurposeJobs).values({ postSlug: `p${Math.random()}`, platform: "linkedin", draft: "Text", ...more }).returning())[0].id;
    const job = async (id: number) => (await db.select().from(repurposeJobs).where(eq(repurposeJobs.id, id)))[0];
    const decide = (id: number, action: string, more: object = {}) => post(repurposeRoute, { id, action, ...more });

    it("saves edits, then freezes the approved copy", async () => {
      const id = await add();
      expect(await decide(id, "save", { draft: "Better" })).toEqual({ ok: true, status: "pending_review" });
      expect(await decide(id, "save")).toMatchObject({ ok: true });
      expect((await job(id)).draft).toBe("Better");
      expect(await decide(id, "approve")).toMatchObject({ ok: true, status: "approved", next: "Copy the approved draft into linkedin manually." });
      expect(await decide(id, "approve")).toEqual({ ok: true, status: "approved", copyReady: true });
      expect(await decide(id, "save", { draft: "Late" })).toMatchObject({ status: 409, error: "Already approved. Reject it before changing the copy." });
      expect((await job(id)).draft).toBe("Better");
    });

    it("lets a person take back an approval, but not what was published", async () => {
      const id = await add({ status: "approved" });
      expect(await decide(id, "reject")).toEqual({ ok: true, status: "rejected" });
      expect(await decide(id, "approve", { draft: "Second try" })).toMatchObject({ ok: true });
      expect((await job(id)).draft).toBe("Second try");
      const out = await add({ status: "published" });
      for (const action of ["reject", "approve", "save"]) expect(await decide(out, action)).toMatchObject({ status: 409, error: "Already published." });
    });

    it("refuses platforms that are not open, and bad requests", async () => {
      expect((await decide(await add({ platform: "facebook" }), "approve")).error).toContain("copy is enabled for the launch");
      expect((await decide(999_999, "save")).status).toBe(404);
      expect((await decide(1, "publish")).status).toBe(400);
    });
  });

  it("gives a reason when a subscriber cannot be synced", async () => {
    const retry = () => post(subscriberRoute, { action: "retry_sync", id: 4 });
    m.retry.mockResolvedValueOnce({ outcome: "pending" });
    expect(await retry()).toMatchObject({ status: 502, error: expect.stringContaining("still pending") });
    m.retry.mockRejectedValueOnce(new Error("down"));
    expect(await retry()).toMatchObject({ status: 502, error: expect.stringContaining("Check the database") });
  });
});
