import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ admin: true, llm: true, post: vi.fn(), run: vi.fn() }));
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("@/lib/auth")>()), authorizeAdmin: () => m.admin }));
vi.mock("@/lib/llm", () => ({ llmConfigured: () => m.llm }));
vi.mock("@/lib/repurpose", () => ({ PLATFORMS: ["linkedin", "x", "instagram", "facebook", "youtube"], repurpose: m.run }));
vi.mock("@/lib/content/blog", async (original) => ({ ...(await original<typeof import("@/lib/content/blog")>()), getStoredPost: m.post }));

import { POST } from "@/app/api/repurpose/route";

const live = { slug: "a", draft: false, origin: "human", authenticityStatus: "verified", reviewedBy: "R", reviewedAt: new Date(0) };
const send = async (body: unknown, type = "application/json") => {
  const response = await POST(new Request("https://x.dev/api/repurpose", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) }));
  return [response.status, await response.json()] as const;
};

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(m, { admin: true, llm: true });
  m.post.mockResolvedValue(live);
  m.run.mockResolvedValue([{ ok: true }, { ok: false, error: "x" }]);
});

describe("repurpose route", () => {
  it("drafts copy for a published post and never publishes it", async () => {
    const [status, body] = await send({ slug: "a", platforms: ["x"] });
    expect([status, body.generated, body.failed]).toEqual([200, 1, [{ ok: false, error: "x" }]]);
    expect(m.run).toHaveBeenCalledWith(live, ["x"]);
    expect(body.next).toContain("manually");
  });

  it("spends no tokens on a request it should refuse", async () => {
    m.admin = false;
    expect((await send({ slug: "a" }))[0]).toBe(401);
    m.admin = true;
    expect((await send({ slug: "a" }, "text/plain"))[0]).toBe(415);
    expect((await send({ slug: "" }))[0]).toBe(400);
    expect((await send({ slug: "a", platforms: ["facebook"] }))[0]).toBe(400);
    m.llm = false;
    expect((await send({ slug: "a" }))[0]).toBe(503);
    m.llm = true;
    m.post.mockResolvedValueOnce(null);
    expect((await send({ slug: "a" }))[0]).toBe(404);
    m.post.mockResolvedValueOnce({ ...live, draft: true });
    expect((await send({ slug: "a" }))[0]).toBe(409);
    expect(m.run).not.toHaveBeenCalled();
  });

  it("reports a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const [cause, text] of [[new Error("quota"), "quota"], ["odd", "odd"]] as const) {
      m.run.mockRejectedValueOnce(cause);
      expect(await send({ slug: "a" })).toEqual([500, { error: text }]);
    }
  });
});
