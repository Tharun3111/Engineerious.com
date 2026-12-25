import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ ok: true, ingest: vi.fn(), sync: vi.fn(), expire: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authorizeCron: () => (m.ok ? { ok: true } : { ok: false, reason: "no" }) }));
vi.mock("@/lib/adapters", () => ({ modelAdapters: () => [] }));
vi.mock("@/lib/db", async (original) => ({ ...(await original<typeof import("@/lib/db")>()), getDb: () => ({}) }));
vi.mock("@/lib/ingest", () => ({ runIngest: m.ingest, summarise: () => ({ ok: true }), ingestHttpStatus: (results: { status: number }) => results.status }));
vi.mock("@/lib/model-sync", () => ({ syncModels: m.sync }));
vi.mock("@/lib/data-cache", async (original) => ({ ...(await original<typeof import("@/lib/data-cache")>()), expireNow: m.expire }));

import { GET } from "@/app/api/cron/models/route";

const run = () => GET(new Request("https://x.dev/api/cron/models"));
beforeEach(() => {
  m.ok = true;
  m.ingest.mockResolvedValue({ status: 200 });
  m.sync.mockResolvedValue({ models: 3 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.clearAllMocks());

describe("GET /api/cron/models", () => {
  it("refreshes the catalogue and clears what readers see", async () => {
    const response = await run();
    expect([response.status, await response.json()]).toEqual([200, { feed: "models", ok: true, catalogue: { models: 3 } }]);
    expect(m.expire).toHaveBeenCalledWith(["feed", "models"].map(() => expect.any(String)), ["/sitemap.xml"]);
    expect(m.expire.mock.calls[0][0]).toContain("models");
  });
  it("reports a failed catalogue without losing the item feed", async () => {
    for (const [cause, error] of [[new Error("offline"), "offline"], ["odd", "odd"]] as const) {
      m.sync.mockRejectedValueOnce(cause);
      const response = await run();
      expect([response.status, (await response.json()).catalogue]).toEqual([502, { error }]);
    }
    expect(m.ingest).toHaveBeenCalledTimes(2);
  });
  it("passes on a failed item feed", async () => {
    m.ingest.mockResolvedValue({ status: 500 });
    expect((await run()).status).toBe(500);
  });
  it("refuses callers without the secret", async () => {
    m.ok = false;
    expect((await run()).status).toBe(401);
    expect(m.sync).not.toHaveBeenCalled();
  });
});
