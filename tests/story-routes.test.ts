import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  returning: vi.fn(), set: vi.fn(), select: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn(),
  runIngest: vi.fn(), buildStories: vi.fn(), refreshStory: vi.fn(), after: vi.fn(), admin: true,
}));
vi.mock("next/cache", () => ({ revalidateTag: m.revalidateTag, revalidatePath: m.revalidatePath, unstable_cache: (fn: unknown) => fn }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: m.after }));
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  authorizeAdmin: () => m.admin,
  authorizeCron: (request: Request) => (request.headers.get("authorization") ? { ok: true } : { ok: false, reason: "no" }),
}));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getDb: () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: m.select }) }) }),
    update: () => ({ set: (value: unknown) => { m.set(value); return { where: () => ({ returning: m.returning }) }; } }),
  }),
}));
vi.mock("@/lib/ingest", async (original) => ({ ...(await original<typeof import("@/lib/ingest")>()), runIngest: m.runIngest }));
vi.mock("@/lib/story-build", async (original) => ({ ...(await original<typeof import("@/lib/story-build")>()), buildStories: m.buildStories, refreshStory: m.refreshStory }));

import { POST as moderateItem } from "@/app/api/admin/items/route";
import { POST as moderateStory } from "@/app/api/admin/stories/route";
import { GET as newsCron } from "@/app/api/cron/news/route";
import { proxy } from "@/proxy";

const post = (body: unknown, type = "application/json") =>
  new Request("https://x.dev/api", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) });

beforeEach(() => { m.admin = true; });
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("hiding a story", () => {
  it.each([["hide", true], ["restore", false]] as const)("%s takes effect at once", async (action, hidden) => {
    m.returning.mockResolvedValue([{ id: 4, slug: "s-01234567" }]);
    const response = await moderateStory(post({ id: 4, action }));
    expect(await response.json()).toEqual({ ok: true, id: 4, hidden });
    expect(m.set.mock.calls[0][0].hiddenAt instanceof Date).toBe(hidden);
    expect(m.revalidateTag).toHaveBeenCalledWith("stories", { expire: 0 });
    expect(m.revalidatePath.mock.calls.flat()).toEqual(["/", "/news", "/news/s-01234567", "/daily", "/rss.xml", "/sitemap.xml"]);
  });

  it("clears again once a page that was already reading has finished", async () => {
    vi.useFakeTimers();
    m.returning.mockResolvedValue([{ id: 4, slug: "s-01234567" }]);
    await moderateStory(post({ id: 4, action: "hide" }));
    expect(m.revalidateTag).toHaveBeenCalledTimes(1);
    const later = m.after.mock.calls[0][0]();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(m.revalidateTag).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await later;
    expect(m.revalidateTag).toHaveBeenCalledTimes(2);
    expect(m.revalidatePath).toHaveBeenCalledTimes(12);
    vi.useRealTimers();
  });

  it("requires admin access, JSON, a valid body, and a real story", async () => {
    m.admin = false;
    expect((await moderateStory(post({ id: 4, action: "hide" }))).status).toBe(401);
    m.admin = true;
    expect((await moderateStory(post({ id: 4, action: "hide" }, "text/plain"))).status).toBe(415);
    for (const bad of [{}, { id: 0, action: "hide" }, { id: 1.5, action: "hide" }, { id: 2 ** 40, action: "hide" }, { id: 1, action: "delete" }, { id: 1, action: "hide", extra: 1 }]) {
      expect((await moderateStory(post(bad))).status, JSON.stringify(bad)).toBe(400);
    }
    expect(m.set).not.toHaveBeenCalled();
    m.returning.mockResolvedValue([]);
    expect((await moderateStory(post({ id: 4, action: "hide" }))).status).toBe(404);
    expect(m.revalidateTag).not.toHaveBeenCalled();
  });
});

describe("moderating an item", () => {
  it("refreshes stories when a report is rejected", async () => {
    m.returning.mockResolvedValueOnce([{ id: 1, status: "rejected", storyId: 8 }]);
    const response = await moderateItem(post({ id: 1, action: "reject" }));
    expect(await response.json()).toEqual({ ok: true, id: 1, status: "rejected" });
    expect(m.refreshStory).toHaveBeenCalledWith(expect.anything(), 8);
    expect(m.set).toHaveBeenCalledWith({ status: "rejected", curatedSnapshot: null, curatedAt: null, curatedBy: null });
    expect(m.revalidateTag).toHaveBeenCalledWith("stories", { expire: 0 });
  });

  it("takes a rejected report off the site even when its story cannot be recomputed", async () => {
    m.returning.mockResolvedValueOnce([{ id: 1, status: "rejected", storyId: 8 }]);
    m.refreshStory.mockRejectedValueOnce(new Error("down"));
    await expect(moderateItem(post({ id: 1, action: "reject" }))).rejects.toThrow("down");
    expect(m.revalidateTag).toHaveBeenCalledWith("stories", { expire: 0 });
    expect(m.revalidatePath).toHaveBeenCalledWith("/news");
  });

  it("approves only a safe, unchanged link", async () => {
    m.select.mockResolvedValueOnce([{ url: "https://a.dev" }]);
    m.returning.mockResolvedValueOnce([{ id: 1, status: "approved", storyId: null }]);
    expect((await moderateItem(post({ id: 1, action: "approve" }))).status).toBe(200);
    expect(m.refreshStory).not.toHaveBeenCalled();
    m.select.mockResolvedValueOnce([{ url: "https://a.dev" }]);
    m.returning.mockResolvedValueOnce([]);
    expect((await moderateItem(post({ id: 1, action: "approve" }))).status).toBe(409);
    m.select.mockResolvedValueOnce([{ url: "javascript:x" }]);
    expect((await moderateItem(post({ id: 1, action: "approve" }))).status).toBe(400);
    m.select.mockResolvedValueOnce([]);
    expect((await moderateItem(post({ id: 1, action: "approve" }))).status).toBe(404);
    m.returning.mockResolvedValueOnce([]);
    expect((await moderateItem(post({ id: 1, action: "reject" }))).status).toBe(404);
  });

  it("rejects unauthorised and malformed requests", async () => {
    expect((await moderateItem(post({ id: 1 }))).status).toBe(400);
    expect((await moderateItem(post({ id: 1 }, "text/plain"))).status).toBe(415);
    m.admin = false;
    expect((await moderateItem(post({ id: 1, action: "reject" }))).status).toBe(401);
  });
});

describe("news cron", () => {
  const run = (authorised = true) => newsCron(new Request("https://x.dev/api/cron/news", { headers: authorised ? { authorization: "Bearer x" } : {} }));
  const built = { considered: 1, relevant: 1, stories: 1, created: 1 };

  it("groups what arrived even when a feed failed, and still raises the alarm", async () => {
    m.buildStories.mockResolvedValue(built);
    m.runIngest.mockResolvedValue([{ slug: "a", ok: true, fetched: 1, inserted: 1 }]);
    const good = await run();
    expect([good.status, (await good.json()).stories]).toEqual([200, built]);
    m.runIngest.mockResolvedValue([{ slug: "a", ok: false, fetched: 0, error: "429" }]);
    const partial = await run();
    expect([partial.status, (await partial.json()).stories]).toEqual([502, built]);
    expect(m.revalidateTag).toHaveBeenCalledWith("stories", "max");
  });

  it("reports a grouping failure without losing the ingest result", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.runIngest.mockResolvedValue([{ slug: "a", ok: true, fetched: 1, inserted: 1 }]);
    for (const [cause, text] of [[new Error("no table"), "no table"], ["odd", "odd"]] as const) {
      m.buildStories.mockRejectedValueOnce(cause);
      const response = await run();
      expect(response.status).toBe(500);
      expect(await response.json()).toMatchObject({ fetched: 1, stories: null, storyError: text });
    }
    // Batches saved before the failure must still show.
    expect(m.revalidateTag).toHaveBeenCalledWith("stories", "max");
  });

  it("refuses callers without the secret", async () => {
    expect((await run(false)).status).toBe(401);
    expect(m.runIngest).not.toHaveBeenCalled();
  });
});

describe("request proxy", () => {
  const visit = (path: string, authorization?: string) =>
    proxy(new NextRequest(`https://x.dev${path}`, { headers: authorization ? { authorization } : {} }));

  it("gives malformed and closed paths a real, unindexed 404", () => {
    for (const path of ["/news/1", "/daily/nope", "/topics/nope", "/models/1", "/resources"]) {
      expect(visit(path).status, path).toBe(404);
      expect(visit(path).headers.get("x-robots-tag"), path).toBe("noindex, nofollow");
    }
    for (const path of ["/news", "/news/story-01234567", "/daily", "/models", "/models/gpt-6.3-astra"]) expect(visit(path).status, path).toBe(200);
  });

  it("guards every admin path and fails closed", () => {
    vi.stubEnv("ADMIN_PASSWORD", "");
    expect(visit("/admin").status).toBe(503);
    vi.stubEnv("ADMIN_PASSWORD", "pw:1");
    for (const path of ["/admin", "/admin/x", "/api/admin/stories"]) expect(visit(path).status, path).toBe(401);
    for (const bad of [`Basic ${btoa("u:pw:2")}`, `Basic ${btoa("u:short")}`, "Basic %%%", "Bearer nope", "Bearer pw:2", "Other x"]) {
      expect(visit("/admin", bad).status, bad).toBe(401);
    }
    for (const good of [`Basic ${btoa("u:pw:1")}`, "Bearer pw:1"]) expect(visit("/admin", good).status).toBe(200);
  });
});
