import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import matter from "gray-matter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", async (original) => {
  const actual = await original<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env } };
});

import nextConfig from "@/next.config";
import robots from "@/app/robots";
import type { BlogPost } from "@/lib/content/blog";
import { relatedPosts } from "@/lib/content/related";
import { curatedAiSourceVersion } from "@/lib/curated-ai-source-version";
import { factualContentHash, myTakeContentHash } from "@/lib/daily-brief";
import { resolveDailyPublishTerminal } from "@/lib/daily-publish";
import { env as readonlyEnv } from "@/lib/env";
import { HANDBOOK_REQUIRED_HEADINGS, parseHandbookEntry } from "@/lib/handbook";
import { enforcePublicMutationRateLimit, hashPublicMutationIdentity } from "@/lib/public-rate-limit";
import { readBoundedJsonMutation } from "@/lib/request-safety";
import { createBroadcastDraft, getBroadcast, newsletterDeliveryConfigured, ResendRequestError, sendBroadcast, upsertContact } from "@/lib/resend";
import { captureSubscriber, retrySubscriberSync, syncCapturedSubscriber } from "@/lib/subscriber-delivery";
import { getMatchingTopicHandbook, getMatchingTopicWriting, topics } from "@/lib/topics";
import type { Database } from "@/lib/db";
import { makeDailyBrief } from "@/tests/daily-fixtures";

const env = readonlyEnv as Record<string, unknown>;
const original = { ...env };

afterEach(() => {
  for (const key of Object.keys(env)) delete env[key];
  Object.assign(env, original);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("site headers and robots", () => {
  it("sends the security headers on every page", async () => {
    const [rule] = await nextConfig.headers!();
    expect(rule.source).toBe("/:path*");
    expect(Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]))).toMatchObject({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Content-Security-Policy": expect.stringContaining("form-action 'self'") });
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("closes to crawlers what the site closes to readers", () => {
    env.siteUrl = "https://x.dev/";
    const disallow = () => (robots().rules as { disallow: string[] }[])[0].disallow;
    env.publicResearchEnabled = false;
    expect(disallow()).toEqual(expect.arrayContaining(["/admin", "/api/", "/resources", "/submit"]));
    env.publicResearchEnabled = true;
    expect(disallow()).toContain("/resources");
    expect(disallow()).not.toContain("/submit");
    expect(robots()).toMatchObject({ sitemap: "https://x.dev/sitemap.xml", host: "https://x.dev" });
  });
});

describe("database choice", () => {
  const load = async (databaseUrl?: string) => {
    vi.resetModules();
    const pg = vi.fn(() => ({ driver: "pg" }));
    const neon = vi.fn(() => ({ driver: "neon" }));
    vi.doMock("drizzle-orm/node-postgres", () => ({ drizzle: pg }));
    vi.doMock("drizzle-orm/neon-http", () => ({ drizzle: neon }));
    vi.doMock("@/lib/env", () => ({ env: { databaseUrl } }));
    const { getDb } = await import("@/lib/db");
    return { getDb, pg, neon };
  };
  afterEach(() => {
    for (const name of ["drizzle-orm/node-postgres", "drizzle-orm/neon-http", "@/lib/env"]) vi.doUnmock(name);
    vi.resetModules();
  });

  it("goes by the host, and connects once", async () => {
    for (const [url, driver] of [["postgresql://u:p@ep-x.us-east-1.aws.neon.tech/db", "neon"], ["postgresql://u:p@localhost/neon", "pg"]]) {
      const { getDb, pg, neon } = await load(url);
      expect(getDb()).toEqual({ driver });
      expect(getDb()).toBe(getDb());
      expect(pg.mock.calls.length + neon.mock.calls.length).toBe(1);
    }
  });

  it("says what to do when there is no address", async () => {
    const { getDb } = await load();
    expect(getDb).toThrow("DATABASE_URL is not set. Copy .env.example to .env.local.");
  });
});

describe("related posts and topics", () => {
  const post = (slug: string, more = {}) => ({ slug, pillar: "mcp", tags: ["a"], featured: false, date: new Date("2026-01-01"), ...more });

  it("suggests the closest posts, newest first when equally close", () => {
    const all = [post("self"), post("old"), post("new", { date: new Date("2026-02-01") }), post("other", { pillar: "x", tags: [] }), post("pick", { featured: true })];
    expect(relatedPosts(post("self"), all).map(({ slug }) => slug)).toEqual(["pick", "new", "old"]);
  });

  it("matches nothing for a topic that does not exist, and ignores broken dates", () => {
    expect(getMatchingTopicWriting([], "nope" as never)).toEqual([]);
    expect(getMatchingTopicHandbook([], "nope" as never)).toEqual([]);
    const entry = {
      draft: false, authenticityStatus: "verified", origin: "human", publishedAt: "2026-01-01", updatedAt: "2026-01-01", reviewedBy: "R", reviewedAt: new Date(0), sources: [{}], myTake: "t", topicSlugs: [topics[0].slug],
    } as unknown as Parameters<typeof getMatchingTopicHandbook>[0][number];
    expect(getMatchingTopicHandbook([entry, { ...entry, updatedAt: "junk" as unknown as Date }], topics[0])).toEqual([entry]);
    expect(getMatchingTopicWriting([] as BlogPost[], topics[0])).toEqual([]);
  });

  it("refuses to fingerprint a source with a broken date", () => {
    expect(() => curatedAiSourceVersion({ id: 1, publishedAt: "junk", firstSeen: new Date(0) } as unknown as Parameters<typeof curatedAiSourceVersion>[0])).toThrow("Invalid source timestamp.");
  });
});

describe("publishing the Daily", () => {
  const brief = makeDailyBrief();
  const expected = { expectedVersion: 3, expectedContentHash: factualContentHash(brief), expectedMyTakeHash: myTakeContentHash(brief.myTake) };
  const row = { status: "pending_review", draftVersion: 3, reviewedContentHash: expected.expectedContentHash, myTakeConfirmedHash: expected.expectedMyTakeHash, dailyPublished: null };

  it("names the reason a brief was not published", () => {
    const reason = (more: object) => resolveDailyPublishTerminal({ ...row, ...more } as Parameters<typeof resolveDailyPublishTerminal>[0], expected);
    expect(reason({ reviewedContentHash: "x" })).toEqual({ outcome: "conflict", reason: "content_not_reviewed" });
    expect(reason({ myTakeConfirmedHash: "x" })).toEqual({ outcome: "conflict", reason: "my_take_not_confirmed" });
    expect(reason({})).toEqual({ outcome: "conflict", reason: "not_publishable" });
    expect(reason({ status: "published", dailyPublished: { broken: true } })).toEqual({ outcome: "conflict", reason: "invalid_published_snapshot" });
  });
});

describe("request bodies", () => {
  const read = (body: BodyInit | null, headers: Record<string, string> = {}, limit = 64) =>
    readBoundedJsonMutation(new Request("https://x.dev/api", { method: "POST", headers: { "content-type": "application/json", ...headers }, body, duplex: "half" } as RequestInit), limit);
  const failure = async (result: ReturnType<typeof read>) => {
    const outcome = await result;
    return outcome.ok ? null : [outcome.response.status, (await outcome.response.json()).error];
  };

  it("handles a missing type, an empty body and an honest length", async () => {
    expect(await failure(readBoundedJsonMutation(new Request("https://x.dev/api", { method: "POST" }), 64))).toEqual([415, "Content-Type must be application/json."]);
    expect(await failure(read(null))).toEqual([400, "Request body must contain valid JSON."]);
    expect(await read("{}", { "content-length": "2" })).toEqual({ ok: true, value: {} });
  });

  it("handles a body that breaks off, and one that cannot be stopped", async () => {
    const broken = new ReadableStream({ start: (controller) => controller.error(new Error("reset")) });
    expect(await failure(read(broken))).toEqual([400, "The request body could not be read."]);
    const endless = new ReadableStream({ pull: (controller) => controller.enqueue(new Uint8Array(50)), cancel: () => { throw new Error("no"); } });
    expect(await failure(read(endless))).toEqual([413, "JSON body must be 64 bytes or fewer."]);
  });

  it.each([0, -1, 1.5, Number.NaN])("needs a sensible limit, not %s", async (limit) => {
    await expect(read("{}", {}, limit)).rejects.toThrow("A positive, integer JSON body limit is required.");
  });
});

describe("rate limits", () => {
  const SECRET = "ab".repeat(32);
  const input = { action: "submit", request: new Request("https://x.dev") } as const;

  it("reads its settings from the environment, and lets local work go on", async () => {
    env.publicMutationRateLimitSecret = undefined;
    expect(await enforcePublicMutationRateLimit(input)).toEqual({ status: "allowed", enforced: false });
    env.publicMutationRateLimitSecret = SECRET;
    const execute = vi.fn(async () => ({ rows: [{ scope: "submit_client" }] }));
    expect(await enforcePublicMutationRateLimit(input, { execute })).toEqual({ status: "allowed", enforced: true });
    env.databaseUrl = undefined;
    expect(await enforcePublicMutationRateLimit(input)).toEqual({ status: "allowed", enforced: false });
    expect(await enforcePublicMutationRateLimit(input, { required: true, clientIdentity: "203.0.113.1" })).toEqual({ status: "unavailable" });
  });

  it("closes when the clock or the secret is broken", async () => {
    const now = new Date("junk");
    expect(await enforcePublicMutationRateLimit(input, { secret: SECRET, now, required: false })).toEqual({ status: "allowed", enforced: false });
    expect(await enforcePublicMutationRateLimit(input, { secret: SECRET, now, required: true, clientIdentity: "203.0.113.1" })).toEqual({ status: "unavailable" });
    expect(() => hashPublicMutationIdentity("weak", "submit_client", "x")).toThrow("Invalid MUTATION_RATE_LIMIT_SECRET.");
  });
});

describe("mail service", () => {
  const answer = (body: unknown, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  const serve = (...answers: (Response | Error | string)[]) => vi.stubGlobal("fetch", vi.fn(async () => {
    const next = answers.shift();
    if (next instanceof Response) return next;
    throw next;
  }));
  const contact = { id: "c1", email: "a@x.dev", unsubscribed: false };
  beforeEach(() => Object.assign(env, { resendApiKey: "k", resendSegmentId: "seg", resendFromAddress: "a@x.dev", newsletterPostalAddress: "Box 1" }));

  it("is ready only with every setting, and refuses to start without them", async () => {
    expect(newsletterDeliveryConfigured()).toBe(true);
    env.newsletterPostalAddress = " ";
    expect(newsletterDeliveryConfigured()).toBe(false);
    env.resendApiKey = undefined;
    expect(newsletterDeliveryConfigured()).toBe(false);
    serve();
    await expect(getBroadcast("b1")).rejects.toThrow("Resend is not configured");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends a broadcast by its id", async () => {
    serve(answer({ id: "b1" }));
    expect(await sendBroadcast("b1")).toEqual({ id: "b1" });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("https://api.resend.com/broadcasts/b1/send");
  });

  it("marks a change as uncertain whenever the answer cannot be read", async () => {
    const send = () => createBroadcastDraft({ subject: "s", html: "h" }).catch((error: ResendRequestError) => [error.ambiguous, error.status, error.message]);
    serve("reset", answer("<html>"), answer({ odd: true }), answer("", 429), answer("", 422));
    expect([await send(), await send(), await send(), await send(), await send()]).toEqual([
      [true, null, "Resend /broadcasts did not return a response: reset"], [true, 200, "Resend /broadcasts returned malformed JSON."],
      [true, 200, "Resend /broadcasts returned an unexpected response shape."], [true, 429, "Resend /broadcasts returned 429: no response body"], [false, 422, expect.any(String)],
    ]);
  });

  it("gives up after 15 seconds", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_url: string, { signal }: RequestInit) => new Promise((_, reject) => signal!.addEventListener("abort", () => reject(new Error("aborted"))))));
    const result = expect(getBroadcast("b1")).rejects.toThrow("did not return a response: aborted");
    await vi.advanceTimersByTimeAsync(15_000);
    await result;
  });

  it("copes with someone else adding the same reader at the same moment", async () => {
    serve(answer(contact), answer({ data: [] }), answer("", 409), answer({ data: [{ id: "seg" }] }));
    expect(await upsertContact("a@x.dev")).toBe("c1");
    serve(answer("", 404), answer("", 409), answer("", 404));
    await expect(upsertContact("a@x.dev")).rejects.toMatchObject({ status: 409 });
  });

  it("passes on every other failure", async () => {
    for (const answers of [[answer("", 500)], [new Error("offline")], [answer("", 404), answer("", 422)], [answer("", 404), new Error("offline")],
      [answer(contact), answer({ data: [] }), answer("", 500)], [answer(contact), answer({ data: [] }), answer("", 409), answer({ data: [] })]]) {
      serve(...answers);
      await expect(upsertContact("a@x.dev")).rejects.toBeInstanceOf(ResendRequestError);
    }
  });
});

describe("saving a subscriber", () => {
  const reader = { id: 1, email: "a@x.dev", resendContactId: null, unsubscribedAt: null };
  const db = ({ inserted = [] as unknown[], updated = [] as unknown[] }) => {
    const where = () => Object.assign(Promise.resolve([]), { returning: async () => updated });
    return { insert: () => ({ values: () => ({ onConflictDoUpdate: () => ({ returning: async () => inserted }) }) }), update: () => ({ set: () => ({ where }) }) } as unknown as Database;
  };
  beforeEach(() => Object.assign(env, { resendApiKey: "k", resendSegmentId: "seg", resendFromAddress: "a@x.dev" }));

  it("reports a row that was not stored, or one that left meanwhile", async () => {
    await expect(captureSubscriber("a@x.dev", db({}))).rejects.toThrow("The subscriber row was not stored.");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "c1", email: "a@x.dev", unsubscribed: true }))));
    expect(await syncCapturedSubscriber(reader, db({}))).toEqual({ outcome: "inactive" });
    expect(await syncCapturedSubscriber(reader, db({ updated: [{ id: 1 }] }))).toEqual({ outcome: "ready" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("a  \n b"); }));
    expect(await syncCapturedSubscriber(reader, db({}))).toMatchObject({ outcome: "pending", error: expect.stringMatching(/: a b$/) });
    expect(retrySubscriberSync).toBeTypeOf("function");
  });
});

describe("handbook", () => {
  const roots: string[] = [];
  afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true }); });
  const body = HANDBOOK_REQUIRED_HEADINGS.concept.map((heading) => `## ${heading}\n\nA concrete explanation of ${heading.toLowerCase()}.`).join("\n\n");
  const front = (more: object = {}) => ({
    schemaVersion: 1, kind: "concept", title: "T entry", summary: "A precise reference entry used only as a fixture.", publishedAt: "2026-08-20T10:00:00.000Z", updatedAt: "2026-08-21T10:00:00.000Z", draft: false,
    origin: "human", sourceStatus: "primary", testedStatus: "tested_once", authenticityStatus: "verified", reviewedBy: "R", reviewedAt: "2026-08-21T11:00:00.000Z", myTake: "Judgment.", tags: ["a"], topicSlugs: ["rag"],
    sources: [{ label: "Docs", publisher: "P", url: "https://docs.dev/a", publishedAt: "2026-08-01", accessedAt: "2026-08-21" }], ...more,
  });
  const parse = (more: object, text = body, kind: "concept" | "model" = "concept") => () => parseHandbookEntry({ frontmatter: front(more), body: text, kind, slug: "an-entry", sourceName: "x.mdx" });

  it("rejects contradictions between dates, tags and facts", () => {
    const facts = { lab: "L", releaseDate: "2026-08-01", accessStatus: "public", openStatus: "open_weights", modalities: ["text"], api: false };
    for (const [more, kind] of [
      [{ updatedAt: "2026-08-19T10:00:00.000Z" }, "concept"], [{ reviewedAt: undefined }, "concept"], [{ tags: ["a", "a"] }, "concept"],
      [{ kind: "model", modelFacts: { ...facts, modalities: ["text", "text"] } }, "model"], [{ kind: "model", modelFacts: { ...facts, releaseDate: "2026-09-01" } }, "model"],
    ] as const) expect(parse(more, body, kind), JSON.stringify(more)).toThrow("Invalid handbook frontmatter");
    expect(parse({}, "  \n ")).toThrow("x.mdx: handbook body cannot be empty.");
    expect(parse({ publishedAt: new Date("2026-08-20T10:00:00Z"), reviewedAt: new Date("2026-08-21T11:00:00Z"), sources: [{ label: "Docs", publisher: "P", url: "https://docs.dev/a", accessedAt: new Date("2026-08-21T00:00:00Z") }] })).not.toThrow();
  });

  it("finds published entries in the site's own folder, newest first", async () => {
    const root = mkdtempSync(join(tmpdir(), "handbook-"));
    roots.push(root);
    const folder = join(root, "content", "handbook", "concepts");
    mkdirSync(folder, { recursive: true });
    for (const [slug, more] of [["b-entry", {}], ["a-entry", {}], ["newer", { updatedAt: "2026-08-21T10:30:00.000Z" }], ["hidden", { draft: true }]] as const) writeFileSync(join(folder, `${slug}.mdx`), matter.stringify(body, front(more)));
    vi.spyOn(process, "cwd").mockReturnValue(root);
    vi.resetModules();
    const handbook = await import("@/lib/handbook");
    expect(handbook.getHandbookStaticParams()).toEqual(["newer", "a-entry", "b-entry"].map((slug) => ({ kind: "concepts", slug })));
    expect(handbook.getPublishedHandbookEntry("concepts", "a-entry")?.title).toBe("T entry");
    for (const [kind, slug] of [["concepts", "hidden"], ["models", "a-entry"], ["nope", "a-entry"], ["concepts", "../x"]]) expect(handbook.getPublishedHandbookEntry(kind, slug), slug).toBeNull();
  });
});
