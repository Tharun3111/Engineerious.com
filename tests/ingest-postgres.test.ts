import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SCHEMA = "ingest_tests";
const url = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const scoped = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dingest_tests,public` : undefined;
  if (scoped) process.env.DATABASE_URL = scoped;
  return scoped;
});
vi.mock("@/lib/env", async (original) => {
  const actual = await original<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env } };
});
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb) };
});

import { items, sources } from "@/db/schema";
import type { IngestAdapter, RawItem } from "@/lib/adapters/types";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { dedupeWithinBatch, prepareIngestRows, runIngest, summarise } from "@/lib/ingest";

const raw = (id: number, more: Partial<RawItem> = {}): RawItem => ({ type: "news", title: `Item ${id}`, url: `https://lab.dev/${id}`, source: "Lab", sourceSlug: "lab", sourceWeight: 2, points: 5, ...more });
const adapter = (slug: string, fetch: () => Promise<RawItem[]>, enabled = true): IngestAdapter => ({ slug, name: slug, type: "news", enabled: () => enabled, fetch });

describe("rows", () => {
  const now = new Date("2026-12-25T00:00:00Z");

  it("drops an item without a usable title or address, never the whole batch", () => {
    const bad = [{ title: null }, { title: "  " }, { url: undefined }, { url: "ftp://lab.dev/1" }] as unknown as Partial<RawItem>[];
    expect(prepareIngestRows([...bad.map((more) => raw(1, more)), raw(2)], now).map(({ title }) => title)).toEqual(["Item 2"]);
  });

  it("treats a broken date as no date", () => {
    const [row] = prepareIngestRows([raw(1, { publishedAt: new Date("junk") })], now);
    expect(row.publishedAt).toBeNull();
    expect(row.score).toBeGreaterThan(0);
  });

  it("waits for review unless a local setting says otherwise", () => {
    const publishedAt = new Date("2026-12-24T00:00:00Z");
    const read = () => prepareIngestRows([raw(1, { publishedAt })], now)[0];
    expect(read()).toMatchObject({ status: "pending", publishedAt });
    Object.assign(env, { requireIngestApproval: false });
    expect(read().status).toBe("approved");
    Object.assign(env, { requireIngestApproval: true });
  });

  it("keeps the stronger of two copies, and the first of two equal ones", () => {
    const weights = (...list: (number | undefined)[]) => dedupeWithinBatch(list.map((sourceWeight, i) => ({ ...prepareIngestRows([raw(1)], now)[0], title: String(i), sourceWeight }))).map(({ title }) => title);
    expect([weights(1, 5, 3), weights(2, 2), weights(undefined, undefined), weights(undefined, 1)]).toEqual([["1"], ["0"], ["0"], ["1"]]);
  });

  it("fills in what a source leaves out, and keeps odd raw values as they are", () => {
    const [plain, list] = prepareIngestRows([raw(1, { points: undefined }), raw(2, { raw: ["a"] })], now);
    expect(plain).toMatchObject({ points: 0, summary: null, author: null, rawJson: null });
    expect(list.rawJson).toEqual(["a"]);
    expect(prepareIngestRows([raw(4, { raw: { stars: 1 } })], now)[0].rawJson).toEqual({ stars: 1 });
    const [safe] = prepareIngestRows([raw(3, { raw: { discussion: " https://hn.dev/1 " } })], now);
    expect(safe.rawJson).toEqual({ discussion: "https://hn.dev/1" });
  });
});

describe.skipIf(!url)("running adapters", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    await pool.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA}`);
    for (const table of ["items", "sources"]) await pool.query(`create table ${SCHEMA}.${table} (like public.${table} including all)`);
  });
  beforeEach(async () => {
    await pool.query("truncate items, sources");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterAll(async () => {
    await pool.query(`drop schema ${SCHEMA} cascade`);
    await pool.end();
  });

  it("saves what works, reports what fails, and records both", async () => {
    const results = await runIngest([
      adapter("good", async () => Array.from({ length: 230 }, (_, i) => raw(i))), adapter("empty", async () => []), adapter("off", async () => [raw(999)], false),
      adapter("dead", async () => { throw new Error("timed out"); }), adapter("odd", async () => { throw "text"; }),
    ]);
    expect(results).toEqual([
      { slug: "good", ok: true, fetched: 230, inserted: 230 }, { slug: "empty", ok: true, fetched: 0, inserted: 0 }, { slug: "off", ok: true, fetched: 0, skipped: "not configured" },
      { slug: "dead", ok: false, fetched: 0, error: "timed out" }, { slug: "odd", ok: false, fetched: 0, error: "text" },
    ]);
    expect(summarise(results)).toMatchObject({ adapters: 5, ok: 3, failed: 2, fetched: 230, written: 230 });
    const saved = await getDb().select().from(sources).orderBy(sources.slug);
    expect(saved.map(({ slug, lastError }) => [slug, lastError])).toEqual([["dead", "timed out"], ["empty", null], ["good", null], ["odd", "text"]]);
  });

  it("does not make an item new again, and lets a stronger source take over", async () => {
    const run = (more: Partial<RawItem>) => runIngest([adapter("feed", async () => [raw(1, more)])]);
    const read = async () => (await getDb().select().from(items))[0];
    await run({ summary: "first" });
    const before = await read();
    await run({ title: "Weaker", sourceWeight: 1, points: 2, summary: "other", author: "Ann" });
    expect(await read()).toMatchObject({ id: before.id, firstSeen: before.firstSeen, title: "Item 1", points: 5, summary: "first", author: "Ann" });
    await run({ title: "Stronger", source: "Primary", sourceWeight: 5, points: 9 });
    expect(await read()).toMatchObject({ id: before.id, firstSeen: before.firstSeen, title: "Stronger", source: "Primary", sourceWeight: 5, points: 9, summary: "first" });
  });

  it("still succeeds when only the bookkeeping fails", async () => {
    vi.mocked(getDb).mockImplementationOnce(() => { throw new Error("down"); });
    expect(await runIngest([adapter("feed", async () => [])])).toEqual([{ slug: "feed", ok: true, fetched: 0, inserted: 0 }]);
    expect(console.warn).toHaveBeenCalledOnce();
  });
});
