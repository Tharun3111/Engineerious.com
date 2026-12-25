import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/db/schema";
import type { ModelSpec } from "@/lib/models";
import { catalogueOf, fixtureSources, ratingRow, sourceModel } from "@/tests/model-fixtures";

/** Runs in its own Postgres schema, so it cannot disturb seeded browser-test data. */
const SCHEMA = "model_tests";
const m = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const url = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dmodel_tests,public` : undefined;
  if (url) process.env.DATABASE_URL = url;
  delete process.env.VERCEL_ENV;
  return { url, throwOnError: vi.fn(() => false) };
});
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb), shouldFailOnDatabaseError: m.throwOnError };
});

import { getDb } from "@/lib/db";
import { getModel, getModels } from "@/lib/model-queries";
import { findChanges, liveSources, syncModels } from "@/lib/model-sync";

const NOW = new Date("2026-12-24T09:00:00Z");
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const GPT = sourceModel("gpt-9", "GPT-9");
const MUSE = sourceModel("muse-9", "Muse 9");
const ROWS = [ratingRow("GPT-9 (High)", "openai", 1500)];
const both = { openai: [GPT], meta: [MUSE] };
const sync = (now: Date, list: Parameters<typeof fixtureSources>[0], rows: unknown[] = ROWS, on?: string) => syncModels(getDb(), now, fixtureSources(list, rows, on));
const read = async (slug: string) => (await getModel(slug)).model!;

describe.skipIf(!m.url)("syncModels", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = new Pool({ connectionString: m.url });
    await pool.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA}; create table ${SCHEMA}.models (like public.models including all)`);
  });
  afterAll(async () => {
    await pool.query(`drop schema ${SCHEMA} cascade`);
    await pool.end();
  });
  beforeEach(() => getDb().delete(models));

  it("fills an empty catalogue without announcing every model as new", async () => {
    expect(await sync(NOW, both)).toEqual({ models: 2, rated: 1, changes: 0, ratingsError: null });
    expect(await read("gpt-9")).toMatchObject({ lab: "openai", ratedOn: "2026-12-23", changes: [], ratings: { overall: [{ rating: 1500, setting: "High" }] }, ratingHistory: [{ date: "2026-12-23", rating: 1500 }] });
    expect(await read("muse-9")).toMatchObject({ ratedOn: null, ratings: {}, ratingHistory: [] });
  });

  it("changes nothing when run twice", async () => {
    await sync(NOW, both);
    const before = (await getModels()).models;
    expect((await sync(NOW, both)).changes).toBe(0);
    expect((await getModels()).models).toEqual(before);
  });

  it("announces a recent launch, but not an old or undated model that was just listed", async () => {
    await sync(NOW, both);
    const added = [sourceModel("gpt-10", "GPT-10", { release_date: "2026-12-20" }), sourceModel("gpt-3", "GPT-3", { release_date: "2023-01-01" }), sourceModel("gpt-x", "GPT-X", { release_date: null })];
    expect((await sync(later(1), { ...both, openai: [GPT, ...added] })).changes).toBe(1);
    expect((await read("gpt-10")).changes).toEqual([{ date: "2026-12-25", kind: "added" }]);
  });

  it("records a price change once, and keeps older changes", async () => {
    await sync(NOW, both);
    const cut = { openai: [{ ...GPT, cost: { input: 1, output: 5 } }], meta: [MUSE] };
    await sync(later(1), cut);
    await sync(later(2), cut);
    await sync(later(3), { openai: [{ ...GPT, cost: { input: 1, output: 5 }, limit: { context: 400_000, output: 8_000 } }], meta: [MUSE] });
    const model = await read("gpt-9");
    expect(model.changes).toEqual([{ date: "2026-12-27", kind: "context", from: 200_000, to: 400_000 }, { date: "2026-12-25", kind: "price", from: [2, 10], to: [1, 5] }]);
    expect(model).toMatchObject({ priceInput: 1, priceOutput: 5 });
  });

  it("ignores exchange-rate noise until it adds up", async () => {
    await sync(NOW, both);
    const at = (input: number) => ({ openai: [{ ...GPT, cost: { input, output: 10 } }], meta: [MUSE] });
    await sync(later(1), at(2.05));
    expect(await read("gpt-9")).toMatchObject({ changes: [], priceInput: 2 });
    await sync(later(2), at(2.1));
    expect((await read("gpt-9")).changes).toEqual([{ date: "2026-12-26", kind: "price", from: [2, 10], to: [2.1, 10] }]);
  });

  it("fills in or drops a price without calling it a change", async () => {
    const free = { openai: [{ ...GPT, cost: { input: 0, output: 0 } }], meta: [MUSE] };
    await sync(NOW, free);
    await sync(later(1), both);
    expect(await read("gpt-9")).toMatchObject({ priceInput: 2, changes: [] });
    await sync(later(2), free);
    expect(await read("gpt-9")).toMatchObject({ priceInput: null, changes: [] });
  });

  it("retires a model only after days of absence, once, and takes it back", async () => {
    await sync(NOW, both);
    const alone = { openai: [GPT] };
    await sync(later(2), alone);
    expect((await read("muse-9")).status).toBe("current");
    await sync(later(3), alone);
    await sync(later(4), alone);
    expect(await read("muse-9")).toMatchObject({ status: "retired", changes: [{ date: "2026-12-27", kind: "retired" }] });
    await sync(later(5), both);
    expect(await read("muse-9")).toMatchObject({ status: "current", changes: [{ kind: "retired" }] });
  });

  it("keeps everything when the list is unreachable, empty or cut short", async () => {
    const many = { openai: ["a", "b", "c", "d", "e"].map((letter) => sourceModel(`gpt-${letter}`, `GPT ${letter}`)) };
    await sync(NOW, many);
    const before = (await getModels()).models;
    await expect(sync(later(9), { openai: many.openai.slice(0, 2) })).rejects.toThrow("2 models, down from 5");
    await expect(sync(later(9), {})).rejects.toThrow("incomplete");
    await expect(syncModels(getDb(), later(9), { catalogue: () => Promise.reject(new Error("offline")), ratings: async () => ({ rows: ROWS, publishedOn: "2026-12-23" }) })).rejects.toThrow("offline");
    expect((await getModels()).models).toEqual(before);
    expect((await sync(later(1), { openai: many.openai.slice(0, 3) })).models).toBe(3);
  });

  it("keeps the last ratings when new ones cannot be read or matched, and says so", async () => {
    await sync(NOW, both);
    const failed = await syncModels(getDb(), later(1), { ...fixtureSources(both, []), ratings: () => Promise.reject(new Error("busy")) });
    expect(failed).toMatchObject({ models: 2, rated: 1, ratingsError: "Error: busy" });
    expect(await sync(later(1), both, [])).toMatchObject({ rated: 1, ratingsError: "No rating matched a model" });
    expect((await read("gpt-9")).ratings.overall![0].rating).toBe(1500);
  });

  it("drops a rating that Arena withdrew", async () => {
    await sync(NOW, both, [...ROWS, ratingRow("Muse 9", "meta", 1400)]);
    await sync(later(1), both);
    expect(await read("muse-9")).toMatchObject({ ratings: {}, ratedOn: null, ratingHistory: [{ rating: 1400 }] });
  });

  it("adds a rating point a week", async () => {
    await sync(NOW, both);
    await sync(later(6), both, [ratingRow("GPT-9", "openai", 1510)], "2026-12-29");
    await sync(later(7), both, [ratingRow("GPT-9", "openai", 1520)], "2026-12-30");
    const model = await read("gpt-9");
    expect(model.ratingHistory.map(({ date, rating }) => [date, rating])).toEqual([["2026-12-30", 1520], ["2026-12-23", 1500]]);
    expect(model.ratings.overall![0].rating).toBe(1520);
  });

  it("does not let histories grow without end", async () => {
    await sync(NOW, both);
    await getDb().update(models).set({
      changes: Array.from({ length: 50 }, () => ({ date: "2025-01-01", kind: "added" as const })),
      ratingHistory: Array.from({ length: 52 }, () => ({ date: "2025-01-01", rating: 1, lower: 1, upper: 1, votes: 1, setting: null })),
    });
    await sync(later(4), { openai: [{ ...GPT, status: "deprecated" } as typeof GPT] });
    const [gpt, muse] = [await read("gpt-9"), await read("muse-9")];
    expect([gpt.changes.length, gpt.changes[0].kind, gpt.ratingHistory.length, gpt.ratingHistory[0].rating]).toEqual([50, "retired", 52, 1500]);
    expect([muse.changes.length, muse.changes[0].kind]).toEqual([50, "retired"]);
  });

  it("finds a model by its address", async () => {
    await sync(NOW, both);
    expect(await getModel("nope")).toMatchObject({ model: null, error: null, models: [{ slug: "gpt-9" }, { slug: "muse-9" }] });
  });
});

describe("findChanges", () => {
  const spec = { status: "current", priceInput: 2, priceOutput: 10, contextTokens: 5 } as ModelSpec;
  it("reports each kind of change", () => {
    expect(findChanges(spec, spec, "d")).toEqual([]);
    expect(findChanges(spec, { ...spec, priceOutput: 8 }, "d")).toEqual([{ date: "d", kind: "price", from: [2, 10], to: [2, 8] }]);
    expect(findChanges({ ...spec, priceInput: 0 }, { ...spec, priceInput: 1 }, "d")).toHaveLength(1);
    expect(findChanges({ ...spec, status: "retired" }, { ...spec, status: "retired" }, "d")).toEqual([]);
  });
});

describe("getModels when the database is down", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.mocked(getDb).mockReset();
    vi.restoreAllMocks();
  });
  const fail = (reason: unknown) => vi.mocked(getDb).mockImplementation(() => { throw reason; });

  it("reports the failure instead of looking empty", async () => {
    fail(new Error("down"));
    expect(await getModels()).toEqual({ models: [], error: "down" });
    expect(await getModel("x")).toEqual({ model: null, models: [], error: "down" });
    fail("odd");
    expect((await getModels({ keepLastGood: true })).error).toBe("odd");
  });
  it("fails a build, so the last good page stays", async () => {
    fail(new Error("down"));
    m.throwOnError.mockReturnValueOnce(true);
    await expect(getModels({ keepLastGood: true })).rejects.toThrow("down");
  });
});

describe("liveSources", () => {
  const page = (rows: unknown[], total: number) => Response.json({ num_rows_total: total, rows: rows.map((row) => ({ row })) });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("reads the catalogue", async () => {
    const fetch = vi.fn(async () => Response.json(catalogueOf({ openai: [GPT] })));
    vi.stubGlobal("fetch", fetch);
    expect(await liveSources.catalogue()).toHaveProperty("openai");
    expect(fetch).toHaveBeenCalledWith("https://models.dev/api.json", expect.objectContaining({ cache: "no-store" }));
  });

  it("waits and tries twice more, then gives up", async () => {
    vi.useFakeTimers();
    const busy = () => new Response("", { status: 503 });
    const fetch = vi.fn().mockResolvedValueOnce(busy()).mockResolvedValueOnce(busy()).mockResolvedValueOnce(Response.json({ ok: 1 }));
    vi.stubGlobal("fetch", fetch);
    const recovered = liveSources.catalogue();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(await recovered).toEqual({ ok: 1 });
    fetch.mockImplementation(async () => busy());
    const failed = expect(liveSources.catalogue()).rejects.toThrow("models.dev answered 503");
    await vi.advanceTimersByTimeAsync(20_000);
    await failed;
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("gives up well inside the five minutes a run may take, however slow the ratings are", async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const slow = new AbortController();
      setTimeout(() => slow.abort(new Error("too slow")), ms);
      return slow.signal;
    });
    const never = (signal: AbortSignal) => new Promise<Response>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    const tries = new Map<string, number>();
    vi.stubGlobal("fetch", vi.fn(async (url: string, { signal }: { signal: AbortSignal }) => {
      tries.set(url, (tries.get(url) ?? 0) + 1);
      // The first page answers at the last attempt, and the pages after it never do.
      return new URL(url).searchParams.get("offset") === "0" && tries.get(url) === 3 ? page([ratingRow("GPT-9", "openai", 1500)], 500) : never(signal);
    }));
    const failed = expect(liveSources.ratings()).rejects.toThrow("too slow");
    await vi.advanceTimersByTimeAsync(240_000);
    await failed;
  });

  it("reads every page of every task", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const query = new URL(url).searchParams;
      asked.push(`${query.get("where")} ${query.get("offset")}`);
      return page([ratingRow("GPT-9", "openai", 1500)], query.get("where")!.includes("coding") ? 101 : 100);
    }));
    const { rows, publishedOn } = await liveSources.ratings();
    expect([rows.length, publishedOn]).toEqual([7, "2026-12-23"]);
    expect(asked).toContain(`"category"='coding' 100`);
    expect(asked).toHaveLength(7);
  });

  it("stops if the server never runs out of rows", async () => {
    const fetch = vi.fn(async () => page([ratingRow("GPT-9", "openai", 1500)], 1_000_000));
    vi.stubGlobal("fetch", fetch);
    await liveSources.ratings();
    expect(fetch).toHaveBeenCalledTimes(6 * 20);
  });

  it.each([[{ error: "busy" }], [{ num_rows_total: 0, rows: [] }], [{ num_rows_total: 1, rows: [{ row: { leaderboard_publish_date: "soon" } }] }]])("refuses a reply it cannot read: %j", async (body) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(body)));
    await expect(liveSources.ratings()).rejects.toThrow();
  });
});
