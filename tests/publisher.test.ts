import { afterEach, beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted((): { bufferToken?: string } => ({}));
vi.mock("@/lib/env", () => ({ env }));

import { ayrsharePublisher, bufferPublisher, getPublisher } from "@/lib/repurpose/publisher";

const at = new Date("2026-12-26T09:00:00Z");
const answer = vi.fn();
const sent = () => JSON.parse(vi.mocked(fetch).mock.lastCall![1]!.body as string);

beforeEach(() => {
  env.bufferToken = undefined;
  vi.stubGlobal("fetch", vi.fn(async () => answer()));
  answer.mockReset().mockReturnValue(Response.json({}));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("posts nothing, and says so, when no service is set up", async () => {
  expect(await getPublisher().schedule({ platform: "x", text: "t" })).toEqual({ ok: false, error: "No publisher configured for x. Use the approved copy manually." });
  expect(await bufferPublisher.schedule({ platform: "x", text: "t" })).toEqual({ ok: false, error: "BUFFER_TOKEN is not set" });
  expect(await ayrsharePublisher.schedule({ platform: "x", text: "t" })).toEqual({ ok: false, error: "AYRSHARE_API_KEY is not set" });
  expect(getPublisher().configured()).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

it("sends to Buffer only when the platform has a channel", async () => {
  env.bufferToken = "b";
  expect(getPublisher()).toBe(bufferPublisher);
  expect(await bufferPublisher.schedule({ platform: "x", text: "t" })).toMatchObject({ ok: false, error: expect.stringContaining("Set BUFFER_CHANNEL_X.") });
  vi.stubEnv("BUFFER_CHANNEL_X", "ch");
  answer.mockReturnValueOnce(Response.json({ updates: [{ id: "u", service_link: "https://x.com/1" }] }));
  expect(await bufferPublisher.schedule({ platform: "x", text: "t", scheduledFor: at })).toEqual({ ok: true, id: "u", url: "https://x.com/1" });
  expect(sent()).toEqual({ channelIds: ["ch"], text: "t", scheduledAt: at.toISOString() });
  expect(await bufferPublisher.schedule({ platform: "x", text: "t" })).toEqual({ ok: true });
  expect(sent()).not.toHaveProperty("scheduledAt");
  answer.mockReturnValueOnce(new Response("busy", { status: 503 }));
  expect(await bufferPublisher.schedule({ platform: "x", text: "t" })).toEqual({ ok: false, error: "Buffer 503: busy" });
});

it("sends to Ayrshare with its own platform names", async () => {
  vi.stubEnv("AYRSHARE_API_KEY", "a");
  expect(getPublisher()).toBe(ayrsharePublisher);
  answer.mockReturnValueOnce(Response.json({ id: "p", postIds: [{ postUrl: "https://x.com/2" }] }));
  expect(await ayrsharePublisher.schedule({ platform: "x", text: "t", scheduledFor: at })).toEqual({ ok: true, id: "p", url: "https://x.com/2" });
  expect(sent()).toEqual({ post: "t", platforms: ["twitter"], scheduleDate: at.toISOString() });
  expect(await ayrsharePublisher.schedule({ platform: "linkedin", text: "t" })).toEqual({ ok: true });
  expect(sent()).toEqual({ post: "t", platforms: ["linkedin"] });
  answer.mockReturnValueOnce(new Response("busy", { status: 503 }));
  expect(await ayrsharePublisher.schedule({ platform: "x", text: "t" })).toEqual({ ok: false, error: "Ayrshare 503: busy" });
});
