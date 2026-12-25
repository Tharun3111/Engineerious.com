import { beforeEach, describe, expect, it, vi } from "vitest";

import { ABSTRACT, makeSourcePaper } from "@/tests/listing-fixtures";

const m = vi.hoisted(() => ({
  allowed: true, fetchPapers: vi.fn(), save: vi.fn(), ingest: vi.fn(), summarise: vi.fn(), repos: vi.fn(), expire: vi.fn(), returning: vi.fn(), set: vi.fn(),
}));
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()), authorizeAdmin: () => m.allowed, authorizeCron: () => (m.allowed ? { ok: true } : { ok: false, reason: "no" }),
}));
vi.mock("@/lib/data-cache", async (original) => ({ ...(await original<typeof import("@/lib/data-cache")>()), expireNow: m.expire }));
vi.mock("@/lib/ingest", async (original) => ({ ...(await original<typeof import("@/lib/ingest")>()), runIngest: m.ingest }));
vi.mock("@/lib/paper-source", async (original) => ({ ...(await original<typeof import("@/lib/paper-source")>()), fetchPapers: m.fetchPapers }));
vi.mock("@/lib/paper-sync", () => ({ savePapers: m.save }));
vi.mock("@/lib/paper-explain", () => ({ summarisePapers: m.summarise }));
vi.mock("@/lib/repo-sync", () => ({ syncRepos: m.repos }));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getDb: () => ({ update: () => ({ set: (value: unknown) => { m.set(value); return { where: () => ({ returning: m.returning }) }; } }) }),
}));

import { POST as listings, readTarget } from "@/app/api/admin/listings/route";
import { GET as oss } from "@/app/api/cron/oss/route";
import { GET as papers } from "@/app/api/cron/papers/route";

const get = () => new Request("https://x.dev/api/cron");
const post = (body: unknown, type = "application/json") => new Request("https://x.dev/api", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) });
const okIngest = [{ slug: "hf-papers", ok: true, fetched: 1, inserted: 1 }];
const done = { status: "done", written: 1, rejected: 0, errors: 0, waiting: 0, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  m.allowed = true;
  m.fetchPapers.mockResolvedValue([makeSourcePaper("2612.00001", { votes: 90, listedOn: new Date().toISOString().slice(0, 10) })]);
  m.save.mockResolvedValue(1);
  m.ingest.mockResolvedValue(okIngest);
  m.summarise.mockResolvedValue(done);
  m.repos.mockResolvedValue({ found: 2, listed: 1 });
  m.returning.mockResolvedValue([{ title: "Thing" }]);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("papers cron", () => {
  it("saves, passes popular ones to the news, summarises, then clears the pages", async () => {
    const response = await papers(get());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ saved: 1, news: { failed: 0, written: 1 }, summaries: done, errors: [] });
    const [[adapter]] = m.ingest.mock.calls[0];
    expect(adapter.enabled()).toBe(true);
    expect(await adapter.fetch()).toEqual([expect.objectContaining({ url: "https://arxiv.org/abs/2612.00001", raw: { feedText: ABSTRACT } })]);
    // A call started at the deadline may run two minutes, inside the five-minute limit.
    expect(m.summarise.mock.calls[0][1].deadline - Date.now() + 120_000).toBeLessThan(300_000);
    expect(m.expire).toHaveBeenCalledWith(["papers"], ["/sitemap.xml"]);
  });

  it("still summarises waiting papers when the list is down", async () => {
    m.fetchPapers.mockRejectedValue(new Error("offline"));
    const response = await papers(get());
    expect([response.status, await response.json()]).toEqual([502, { saved: null, news: null, summaries: done, errors: ["fetch: offline"] }]);
    expect(m.ingest).not.toHaveBeenCalled();
  });

  it.each([
    ["saving", () => m.save.mockRejectedValue("no table"), ["save: no table"]],
    ["the news items", () => m.ingest.mockResolvedValue([{ slug: "hf-papers", ok: false, fetched: 0, error: "x" }]), []],
    ["the AI key", () => m.summarise.mockResolvedValue({ ...done, status: "failed" }), []],
    ["summarising", () => m.summarise.mockRejectedValue(new Error("db")), ["summarise: db"]],
  ])("reports a failure in %s", async (_, arrange, errors) => {
    arrange();
    const response = await papers(get());
    expect([response.status, (await response.json()).errors]).toEqual([502, errors]);
    expect(m.expire).toHaveBeenCalled();
  });
});

describe("open-source cron", () => {
  it("refreshes items and projects together", async () => {
    const response = await oss(get());
    expect([response.status, (await response.json()).projects]).toEqual([200, { found: 2, listed: 1 }]);
    expect(m.expire).toHaveBeenCalledWith(["feed", "repos"], ["/sitemap.xml"]);
  });

  it("reports either failure without losing the other", async () => {
    for (const [cause, error] of [[new Error("limit"), "limit"], ["odd", "odd"]] as const) {
      m.repos.mockRejectedValueOnce(cause);
      const response = await oss(get());
      expect([response.status, (await response.json()).projects]).toEqual([502, { error }]);
    }
    m.ingest.mockResolvedValue([{ slug: "github-search", ok: false, fetched: 0, error: "x" }]);
    expect((await oss(get())).status).toBe(502);
  });
});

describe("taking a listing down", () => {
  it.each([
    ["2612.39766", { paperId: "2612.39766" }], ["https://arxiv.org/pdf/2612.39766v2", { paperId: "2612.39766" }], ["https://engineerious.com/papers/2612.39766", { paperId: "2612.39766" }],
    ["acme/tool.js", { repoName: "acme/tool.js" }], ["https://github.com/Acme/Tool/", { repoName: "Acme/Tool" }], ["https://evil.dev/a/b", null], ["words here", null], ["acme", null],
  ])("understands %s", (target, expected) => expect(readTarget(target)).toEqual(expected));

  it.each([["2612.39766", "papers"], ["acme/tool", "repos"]])("hides and restores %s at once", async (target, tag) => {
    const hidden = await listings(post({ action: "hide", target }));
    expect(await hidden.json()).toEqual({ ok: true, title: "Thing", hidden: true });
    expect(m.set.mock.calls[0][0].hiddenAt).toBeInstanceOf(Date);
    expect(m.expire).toHaveBeenCalledWith([tag], ["/sitemap.xml"]);
    expect(await (await listings(post({ action: "restore", target }))).json()).toMatchObject({ hidden: false });
    expect(m.set.mock.calls[1][0].hiddenAt).toBeNull();
  });

  it("requires admin access, a readable target and a real listing", async () => {
    for (const bad of [{}, { action: "hide", target: "nope" }, { action: "drop", target: "acme/tool" }, { action: "hide", target: "acme/tool", id: 1 }]) expect((await listings(post(bad))).status).toBe(400);
    expect((await listings(post({}, "text/plain"))).status).toBe(415);
    m.returning.mockResolvedValue([]);
    expect((await listings(post({ action: "hide", target: "acme/tool" }))).status).toBe(404);
    m.allowed = false;
    expect((await listings(post({ action: "hide", target: "acme/tool" }))).status).toBe(401);
    expect(m.expire).not.toHaveBeenCalled();
  });
});

it("both crons refuse callers without the secret", async () => {
  m.allowed = false;
  expect([(await papers(get())).status, (await oss(get())).status]).toEqual([401, 401]);
  expect(m.fetchPapers).not.toHaveBeenCalled();
  expect(m.repos).not.toHaveBeenCalled();
});
