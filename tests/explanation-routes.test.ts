import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  admin: true, limit: vi.fn(), select: vi.fn(), insert: vi.fn(), set: vi.fn(), returning: vi.fn(), setEnabled: vi.fn(),
  explain: vi.fn(), edition: vi.fn(), revalidateTag: vi.fn(), expire: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidateTag: m.revalidateTag, revalidatePath: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/data-cache", async (original) => ({ ...(await original<typeof import("@/lib/data-cache")>()), expireNow: m.expire }));
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  authorizeAdmin: () => m.admin,
  authorizeCron: (request: Request) => (request.headers.get("authorization") ? { ok: true } : { ok: false, reason: "no" }),
}));
vi.mock("@/lib/public-rate-limit", () => ({ enforcePublicMutationRateLimit: m.limit }));
vi.mock("@/lib/explain", () => ({ explainStories: m.explain, setExplanationsEnabled: m.setEnabled, explanationsEnabled: vi.fn() }));
vi.mock("@/lib/edition-build", () => ({ buildEdition: m.edition }));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getDb: () => ({
    select: () => ({ from: () => ({ where: m.select }) }),
    insert: () => ({ values: m.insert }),
    update: () => ({ set: (value: unknown) => { m.set(value); return { where: () => ({ returning: m.returning }) }; } }),
  }),
}));

import { POST as admin } from "@/app/api/admin/explanations/route";
import { GET as cron } from "@/app/api/cron/edition/route";
import { POST as report } from "@/app/api/report/route";

const post = (body: unknown, type = "application/json") =>
  new Request("https://x.dev/api", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) });

beforeEach(() => {
  m.admin = true;
  m.limit.mockResolvedValue({ status: "allowed" });
  m.select.mockResolvedValue([{ id: 4 }]);
  m.insert.mockResolvedValue(undefined);
  m.returning.mockResolvedValue([{ id: 4 }]);
});
afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

describe("reporting a problem", () => {
  it("stores the reason and the note, and nothing about the reader", async () => {
    const response = await report(post({ storyId: 4, reason: "wrong", note: "  Bad number. ", company: "" }));
    expect([response.status, await response.json(), response.headers.get("cache-control")]).toEqual([200, { ok: true }, "private, no-store"]);
    expect(m.insert).toHaveBeenCalledWith({ storyId: 4, reason: "wrong", note: "Bad number." });
    await report(post({ storyId: 4, reason: "other" }));
    expect(m.insert).toHaveBeenLastCalledWith({ storyId: 4, reason: "other", note: null });
  });

  it("rejects bad input before touching the database", async () => {
    for (const bad of [{}, { storyId: 0, reason: "wrong" }, { storyId: "4", reason: "wrong" }, { storyId: 2 ** 40, reason: "wrong" }, { storyId: 4, reason: "spam" }, { storyId: 4, reason: "toString" }, { storyId: 4, reason: "wrong", note: "x".repeat(501) }, { storyId: 4, reason: "wrong", email: "a@b.c" }]) {
      expect((await report(post(bad))).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await report(post({}, "text/plain"))).status).toBe(415);
    expect(m.limit).not.toHaveBeenCalled();
  });

  it("thanks a bot without storing anything", async () => {
    expect(await (await report(post({ storyId: 4, reason: "wrong", company: "Bot Inc" }))).json()).toEqual({ ok: true });
    expect(m.limit).not.toHaveBeenCalled();
  });

  it("limits floods, and refuses when it cannot count them", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.limit.mockResolvedValueOnce({ status: "limited", retryAfterSeconds: 90 });
    const limited = await report(post({ storyId: 4, reason: "wrong" }));
    expect([limited.status, limited.headers.get("retry-after")]).toEqual([429, "90"]);
    m.limit.mockResolvedValueOnce({ status: "unavailable" });
    expect((await report(post({ storyId: 4, reason: "wrong" }))).status).toBe(503);
    m.limit.mockRejectedValueOnce(new Error("secret detail"));
    const failed = await report(post({ storyId: 4, reason: "wrong" }));
    expect([failed.status, JSON.stringify(await failed.json())]).toEqual([503, expect.not.stringContaining("secret")]);
    expect(log).toHaveBeenCalledTimes(2);
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("takes a report on a paper, but only one subject at a time", async () => {
    m.select.mockResolvedValue([{ id: "2612.00001" }]);
    expect((await report(post({ paperId: "2612.00001", reason: "wrong" }))).status).toBe(200);
    expect(m.insert).toHaveBeenCalledWith({ storyId: undefined, paperId: "2612.00001", reason: "wrong", note: null });
    for (const subject of [{}, { storyId: 4, paperId: "2612.00001" }, { paperId: "../x" }]) {
      expect((await report(post({ ...subject, reason: "wrong" }))).status, JSON.stringify(subject)).toBe(400);
    }
  });

  it("says when the story is gone", async () => {
    m.select.mockResolvedValue([]);
    expect((await report(post({ storyId: 4, reason: "wrong" }))).status).toBe(404);
    expect(m.insert).not.toHaveBeenCalled();
  });
});

describe("admin control of AI text", () => {
  it.each([["hide", true], ["restore", false]] as const)("%s takes effect at once", async (action, hidden) => {
    expect((await admin(post({ action, storyId: 4 }))).status).toBe(200);
    expect(m.set.mock.calls[0][0].hiddenAt instanceof Date).toBe(hidden);
    expect(m.expire).toHaveBeenCalledWith(["stories", "papers", "daily-briefs"], ["/", "/daily", "/calendar", "/sitemap.xml", "/rss.xml"]);
  });

  it("switches every explanation off", async () => {
    expect((await admin(post({ action: "switch", enabled: false }))).status).toBe(200);
    expect(m.setEnabled).toHaveBeenCalledWith(expect.anything(), false);
    expect(m.expire).toHaveBeenCalledOnce();
  });

  it("closes a report without clearing public pages", async () => {
    expect((await admin(post({ action: "resolve", reportId: 9 }))).status).toBe(200);
    expect(m.set.mock.calls[0][0].resolvedAt).toBeInstanceOf(Date);
    expect(m.expire).not.toHaveBeenCalled();
  });

  it("requires admin access, a valid body, and a real target", async () => {
    m.returning.mockResolvedValue([]);
    expect((await admin(post({ action: "hide", storyId: 4 }))).status).toBe(404);
    expect((await admin(post({ action: "resolve", reportId: 4 }))).status).toBe(404);
    expect(m.expire).not.toHaveBeenCalled();
    for (const bad of [{}, { action: "hide" }, { action: "switch", enabled: "no" }, { action: "resolve", storyId: 1 }, { action: "hide", storyId: 1, enabled: true }]) {
      expect((await admin(post(bad))).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await admin(post({}, "text/plain"))).status).toBe(415);
    m.admin = false;
    expect((await admin(post({ action: "switch", enabled: true }))).status).toBe(401);
    expect(m.setEnabled).not.toHaveBeenCalled();
  });
});

describe("edition cron", () => {
  const run = (authorised = true) => cron(new Request("https://x.dev/api/cron/edition", { headers: authorised ? { authorization: "Bearer x" } : {} }));
  const explained = { status: "done", written: 3, rejected: 0, errors: 0, waiting: 0, error: null };
  const edition = { date: "2026-12-24", stories: 3, explained: 3, saved: true };
  beforeEach(() => {
    m.explain.mockResolvedValue(explained);
    m.edition.mockResolvedValue(edition);
  });

  it("explains first, then picks the edition", async () => {
    const response = await run();
    expect([response.status, await response.json()]).toEqual([200, { explained, edition, errors: [] }]);
    expect(m.explain.mock.invocationCallOrder[0]).toBeLessThan(m.edition.mock.invocationCallOrder[0]);
    const { deadline } = m.explain.mock.calls[0][1];
    // A call started at the deadline may run two minutes, inside the five-minute limit.
    expect(deadline - Date.now() + 120_000).toBeLessThan(300_000);
    expect(m.revalidateTag).toHaveBeenCalledWith("stories", "max");
  });

  it("still builds an edition of headlines when the AI setup is wrong", async () => {
    m.explain.mockResolvedValue({ ...explained, status: "failed", error: "bad key" });
    const response = await run();
    expect([response.status, (await response.json()).edition]).toEqual([502, edition]);
  });

  it("carries on past either failure and reports both", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.explain.mockRejectedValue(new Error("no table"));
    m.edition.mockRejectedValue("odd");
    const response = await run();
    expect([response.status, await response.json()]).toEqual([500, { explained: null, edition: null, errors: ["explain: no table", "edition: odd"] }]);
    expect(m.revalidateTag).toHaveBeenCalled();
  });

  it("refuses callers without the secret", async () => {
    expect((await run(false)).status).toBe(401);
    expect(m.explain).not.toHaveBeenCalled();
  });
});
