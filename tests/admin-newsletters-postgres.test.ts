import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SCHEMA = "admin_newsletter_tests";
const m = vi.hoisted(() => ({ db: null as unknown, configured: true, postal: "1 Main St" as string | undefined, create: vi.fn(), get: vi.fn(), send: vi.fn(), count: vi.fn() }));
const url = vi.hoisted(() => {
  process.env.ADMIN_PASSWORD = "admin-test";
  const base = process.env.TEST_DATABASE_URL;
  return base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dadmin_newsletter_tests,public` : "";
});
vi.mock("@/lib/db", async (original) => ({ ...(await original<typeof import("@/lib/db")>()), getDb: () => m.db }));
vi.mock("@/lib/env", async (original) => {
  const { env } = await original<typeof import("@/lib/env")>();
  return { env: { ...env, siteUrl: "https://x.dev", get newsletterPostalAddress() { return m.postal; } } };
});
vi.mock("@/lib/resend", async (original) => ({ ...(await original<typeof import("@/lib/resend")>()), newsletterDeliveryConfigured: () => m.configured, createBroadcastDraft: m.create, getBroadcast: m.get, sendBroadcast: m.send }));
vi.mock("@/lib/subscriber-queries", async (original) => {
  const actual = await original<typeof import("@/lib/subscriber-queries")>();
  m.count.mockImplementation(actual.countActiveUnsyncedSubscribers);
  return { ...actual, countActiveUnsyncedSubscribers: m.count };
});

import { POST } from "@/app/api/admin/newsletters/route";
import { digests, subscribers } from "@/db/schema";
import { factualContentHash, myTakeContentHash } from "@/lib/daily-brief";
import { ResendRequestError } from "@/lib/resend";
import { makeDailyBrief } from "@/tests/daily-fixtures";
import { raceDatabase } from "@/tests/race-db";

const brief = makeDailyBrief();
const when = new Date("2026-08-25T13:00:00Z");
type Answer = { http: number; status?: string; error?: string; subject?: string; newsletterVersion?: number; currentVersion?: number; idempotent?: boolean; broadcastId?: string };

describe.skipIf(!url)("newsletter outbox", () => {
  const race = raceDatabase(url || "postgresql://localhost/none");
  const { db } = race;
  let id = 0;
  beforeAll(async () => {
    m.db = db;
    await race.open(SCHEMA, ["digests", "subscribers"]);
  });
  afterAll(() => race.close(SCHEMA));
  beforeEach(async () => {
    await race.run(`truncate ${SCHEMA}.digests, ${SCHEMA}.subscribers`);
    m.configured = true;
    m.postal = "1 Main St";
    m.create.mockReset().mockResolvedValue({ id: "bc-1" });
    m.get.mockReset().mockResolvedValue({ id: "bc-1", status: "draft" });
    m.send.mockReset().mockResolvedValue({ id: "bc-1" });
    [{ id }] = await db.insert(digests).values({
      date: "2026-08-25", status: "published", publishedAt: when, dailyPublished: brief, reviewedAt: when, reviewedBy: "R", reviewedContentHash: factualContentHash(brief),
      myTakeConfirmedAt: when, myTakeConfirmedBy: "R", myTakeConfirmedHash: myTakeContentHash(brief.myTake),
    }).returning();
  });

  const row = async () => (await db.select().from(digests).where(eq(digests.id, id)))[0];
  const set = (values: Partial<typeof digests.$inferInsert>) => db.update(digests).set(values).where(eq(digests.id, id));
  const change = (sql: string) => `update ${SCHEMA}.digests set ${sql}`;
  const act = async (action: string, expectedVersion?: number, more: object = {}): Promise<Answer> => {
    const version = expectedVersion ?? (await row()).newsletterVersion;
    const response = await POST(new Request("https://x.dev/api/admin/newsletters", { method: "POST", headers: { authorization: "Bearer admin-test", "content-type": "application/json" }, body: JSON.stringify({ id, action, expectedVersion: version, ...more }) }));
    return { http: response.status, ...(await response.json()) };
  };
  const approved = async () => { await act("prepare"); await act("approve"); };
  const state = async () => { const { newsletterStatus, newsletterBroadcastId, newsletterError, newsletterVersion } = await row(); return { status: newsletterStatus, broadcast: newsletterBroadcastId, error: newsletterError, version: newsletterVersion }; };

  it("goes from draft to queued, sending exactly once", async () => {
    expect(await act("prepare")).toMatchObject({ http: 200, status: "draft", newsletterVersion: 1 });
    expect(await act("save", 1, { subject: "A better subject" })).toMatchObject({ status: "draft", newsletterVersion: 2, subject: "A better subject" });
    expect(await act("save", 2, { subject: "A better subject" })).toMatchObject({ idempotent: true, newsletterVersion: 2 });
    expect(await act("approve", 2)).toMatchObject({ status: "approved", newsletterVersion: 3 });
    expect(await act("approve", 2)).toMatchObject({ idempotent: true, newsletterVersion: 3 });
    expect(await act("send", 3)).toMatchObject({ status: "queued", broadcastId: "bc-1", newsletterVersion: 5 });
    expect((await act("send", 5)).error).toBe("Only an explicitly approved newsletter can be sent.");
    expect(m.send).toHaveBeenCalledOnce();
    m.get.mockResolvedValue({ id: "bc-1", status: "sent" });
    expect(await act("reconcile")).toMatchObject({ status: "sent" });
    expect((await row()).emailSentAt).toBeTruthy();
    expect(await act("reconcile")).toMatchObject({ status: "sent", idempotent: true });
  });

  it("answers bad and unknown requests plainly", async () => {
    expect((await act("save", 0, { subject: "" })).http).toBe(400);
    const missing = await act("prepare", 0, { id: 999_999 });
    expect([missing.http, missing.error]).toEqual([404, "Digest not found."]);
  });

  describe("preparing", () => {
    it("happens once, for the current version", async () => {
      expect((await act("prepare", 5)).error).toContain("Reload before preparing it.");
      await act("prepare");
      expect((await act("prepare")).error).toBe("This Daily Brief already has a prepared newsletter.");
    });

    it("needs a postal address and a matching, published day", async () => {
      m.postal = " ";
      expect(await act("prepare")).toMatchObject({ http: 503, error: "NEWSLETTER_POSTAL_ADDRESS is not configured" });
      m.postal = "1 Main St";
      await set({ date: "2026-08-26" });
      expect(await act("prepare")).toMatchObject({ http: 409, error: "The published Daily snapshot does not match its digest date." });
    });
  });

  it("notices when another session got there first", async () => {
    const bump = change("newsletter_version = newsletter_version + 1");
    race.before(/^update "digests"/, bump);
    expect((await act("prepare")).error).toBe("The newsletter changed while it was being prepared.");
    await act("prepare");
    for (const [action, message, more] of [["save", "being saved", { subject: "Other" }], ["approve", "being approved", {}]] as const) {
      race.before(/^update "digests"/, bump);
      expect((await act(action, undefined, more)).error).toContain(message);
      expect((await act(action, 0, more)).error).toContain("changed in another session");
    }
    await act("approve");
    expect((await act("send", 0)).error).toContain("Reload before sending.");
    expect((await act("reopen", 0)).error).toContain("Reload before reopening.");
    race.before(/^update "digests"/, bump);
    expect((await act("reopen")).error).toContain("being reopened");
  });

  describe("approving and reopening", () => {
    it("approves only the exact text a person saw", async () => {
      await act("prepare");
      m.postal = "2 Other St";
      expect((await act("approve")).error).toContain("Save the draft before approving.");
      m.postal = undefined;
      for (const [action, more] of [["approve", {}], ["save", { subject: "S" }]] as const) expect((await act(action, undefined, more)).http).toBe(503);
      m.postal = "1 Main St";
      await act("approve");
      const { newsletterVersion } = await row();
      expect((await act("approve", newsletterVersion)).error).toBe("Only an unsent draft can be approved.");
      expect((await act("save", newsletterVersion, { subject: "Late" })).error).toBe("Only an unsent draft can be edited.");
      await set({ emailHtml: "changed" });
      expect((await act("approve", newsletterVersion - 1)).http).toBe(409);
    });

    it("reopens an approval, and is safe to repeat", async () => {
      await approved();
      expect(await act("reopen", 2)).toMatchObject({ status: "draft", newsletterVersion: 3 });
      expect(await act("reopen", 2)).toMatchObject({ status: "draft", idempotent: true });
      expect((await act("reopen", 3)).error).toContain("Only an approved or definitively failed");
      await set({ newsletterSubject: null });
      expect(await act("reopen", 2)).not.toHaveProperty("subject");
      await set({ newsletterStatus: "failed" });
      expect(await act("reopen", 3)).toMatchObject({ status: "draft" });
      await set({ newsletterStatus: "approved", newsletterBroadcastId: "bc-1" });
      expect((await act("reopen")).error).toContain("A provider draft already exists.");
      await set({ newsletterStatus: "draft", newsletterBroadcastId: null });
      expect((await act("approve")).error).toContain("artifact is stale");
    });
  });

  describe("before sending", () => {
    beforeEach(approved);

    it("sends only what was approved", async () => {
      for (const values of [{ newsletterApprovedHash: null }, { newsletterApprovedHash: "a".repeat(64) }, { dailyPublished: { broken: true } }]) {
        const before = await row();
        await set(values);
        expect((await act("send")).error).toContain("is not currently approved");
        await set(before);
      }
      m.postal = "";
      expect((await act("send")).error).toContain("is not currently approved");
      expect(m.create).not.toHaveBeenCalled();
    });

    it("waits until every reader is known to the mail service", async () => {
      await db.insert(subscribers).values([{ email: "a@x.dev" }]);
      expect((await act("send")).error).toContain("1 active subscriber is not synced");
      await db.insert(subscribers).values([{ email: "b@x.dev" }]);
      expect((await act("send")).error).toContain("2 active subscribers are not synced");
      await db.delete(subscribers);
      race.before(/with eligible/, `insert into ${SCHEMA}.subscribers (email) values ('late@x.dev')`);
      expect((await act("send")).error).toContain("The send claim lost a race");
      m.count.mockRejectedValueOnce(new Error("down"));
      expect((await act("send")).http).toBe(503);
      m.configured = false;
      expect((await act("send")).http).toBe(503);
      expect(m.create).not.toHaveBeenCalled();
      expect((await state()).status).toBe("approved");
    });
  });

  describe("when the mail service misbehaves", () => {
    beforeEach(approved);

    it("marks a refused newsletter as failed, so it can be fixed and reopened", async () => {
      m.create.mockRejectedValueOnce(new ResendRequestError("bad sender", { status: 422, ambiguous: false }));
      expect(await act("send")).toMatchObject({ http: 502, currentVersion: 4 });
      expect(await state()).toMatchObject({ status: "failed", error: "bad sender" });
      expect(await act("reopen")).toMatchObject({ status: "draft" });
      await act("approve");
      m.create.mockImplementationOnce(async () => { await set({ newsletterVersion: 50 }); throw new ResendRequestError("bad sender", { status: 422, ambiguous: false }); });
      expect((await act("send", 6)).currentVersion).toBe(7);
      expect((await state()).status).toBe("sending");
    });

    it("never sends when the draft's id could not be stored", async () => {
      m.create.mockImplementationOnce(async () => { race.before(/set "newsletter_broadcast_id"/, new Error("gone")); return { id: "bc-1" }; });
      expect((await act("send")).error).toContain("could not be persisted. It was not sent");
      expect((await state()).status).toBe("sending");

      await set({ newsletterStatus: "approved" });
      m.create.mockImplementationOnce(async () => { race.before(/set "newsletter_broadcast_id"/, change("newsletter_version = 60")); return { id: "bc-1" }; });
      expect((await act("send")).error).toContain("the outbox changed before its ID could be recorded");
      expect(m.send).not.toHaveBeenCalled();
    });

    it("still answers when the problem itself cannot be stored", async () => {
      m.create.mockImplementationOnce(async () => { race.before(/^update "digests"/, new Error("gone"), 2); return { id: "bc-1" }; });
      expect(await act("send")).toMatchObject({ http: 502, error: expect.stringContaining("It was not sent") });
      expect(await state()).toMatchObject({ status: "sending", broadcast: null, error: null });
      expect(m.send).not.toHaveBeenCalled();
    });

    it("stops at anything unexpected about the stored draft", async () => {
      for (const [setup, message] of [
        [() => m.get.mockRejectedValueOnce(new Error("down")), "could not be read"],
        [() => m.get.mockResolvedValueOnce({ id: "bc-2", status: "draft" }), "mismatched broadcast ID"],
        [() => m.send.mockResolvedValueOnce({ id: "bc-2" }), "not safely final"],
      ] as const) {
        await set({ newsletterStatus: "approved", newsletterBroadcastId: null });
        setup();
        expect(await act("send")).toMatchObject({ http: 502, error: expect.stringContaining(message) });
        expect(await state()).toMatchObject({ status: "sending", broadcast: "bc-1", error: expect.any(String) });
      }
    });

    it("records what the service already did, instead of sending again", async () => {
      await set({ newsletterBroadcastId: "bc-1" });
      m.get.mockResolvedValue({ id: "bc-1", status: "sent" });
      expect(await act("send")).toMatchObject({ status: "sent" });
      expect([m.create.mock.calls.length, m.send.mock.calls.length]).toEqual([0, 0]);
    });

    it("notices a change while the result is being stored", async () => {
      m.send.mockImplementationOnce(async () => { await set({ newsletterVersion: 70 }); return { id: "bc-1" }; });
      expect((await act("send")).error).toContain("while provider status was being recorded");
    });
  });

  describe("reconciling", () => {
    it("asks the service only when there is something to ask", async () => {
      await act("prepare");
      expect((await act("reconcile", 0)).error).toContain("Reload before reconciling.");
      expect((await act("reconcile")).error).toContain("No provider broadcast ID is stored.");
      await set({ newsletterBroadcastId: "bc-1" });
      expect((await act("reconcile")).error).toContain("cannot be reconciled");
      await set({ newsletterStatus: "canceled" });
      expect(await act("reconcile")).toMatchObject({ status: "canceled", idempotent: true });
      expect(m.get).not.toHaveBeenCalled();
    });

    it("trusts only a matching answer", async () => {
      await set({ newsletterStatus: "queued", newsletterBroadcastId: "bc-1" });
      m.get.mockRejectedValueOnce(new Error("down"));
      expect(await act("reconcile")).toMatchObject({ http: 502, error: "Provider status is unavailable: down" });
      m.get.mockResolvedValueOnce({ id: "bc-2", status: "sent" });
      expect((await act("reconcile")).error).toBe("Resend returned a mismatched broadcast ID.");
      m.get.mockResolvedValueOnce({ id: "bc-1", status: "queued" });
      expect(await act("reconcile")).toMatchObject({ status: "queued", idempotent: true });
      await set({ newsletterStatus: "approved" });
      m.get.mockResolvedValueOnce({ id: "bc-1", status: "canceled" });
      expect(await act("reconcile")).toMatchObject({ status: "canceled" });
    });
  });
});
