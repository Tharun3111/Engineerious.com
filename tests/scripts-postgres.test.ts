import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { raceDatabase } from "./race-db";

const SCHEMA = "script_tests";
const base = process.env.TEST_DATABASE_URL;
const url = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3D${SCHEMA},public` : "";

const removed = vi.hoisted(() => vi.fn());
vi.mock("node:fs", async (original) => {
  const actual = await original<typeof import("node:fs")>();
  // The seed clears the build cache of the folder it runs in: here, the real one.
  return { ...actual, rmSync: (path: string, options: object) => (path.startsWith(".next") ? removed(path) : actual.rmSync(path, options)) };
});

describe.skipIf(!base)("scripts that write to a database", () => {
  const race = raceDatabase(url);
  const originalArgv = process.argv;
  let folder: string;
  let output: string;

  beforeAll(() =>
    race.open(SCHEMA, ["posts", "digests", "items", "stories", "story_explanations", "daily_editions", "models", "papers", "repos"]),
  );
  afterAll(() => race.close(SCHEMA));

  beforeEach(() => {
    output = "";
    process.exitCode = undefined;
    folder = mkdtempSync(join(tmpdir(), "engineerious-scripts-"));
    vi.resetModules();
    vi.spyOn(process, "cwd").mockReturnValue(folder); // No env file here, so never a real database.
    vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    for (const level of ["log", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...parts) => void (output += `${parts.join(" ")}\n`));
    }
  });
  afterEach(() => {
    process.argv = originalArgv;
    process.exitCode = undefined;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(folder, { recursive: true, force: true });
  });

  describe("browser-test data", () => {
    const count = async (table: string) => Number((await race.run(`select count(*) from ${SCHEMA}.${table}`)).rows[0].count);
    const seed = async (database: string | undefined) => {
      vi.resetModules();
      vi.stubEnv("TEST_DATABASE_URL", database);
      await (await import("@/scripts/e2e-seed")).finished;
    };

    it("refuses anything but a local test database", async () => {
      await seed("postgresql://user@db.example.com/engineerious_test");
      expect(process.exitCode).toBe(1);
      expect(output).toContain("[e2e-seed] TEST_DATABASE_URL must point at this machine");
      expect(removed).not.toHaveBeenCalled();
    });

    it("fills every section, and gives the same result when run again", async () => {
      const tables = ["posts", "digests", "items", "stories", "story_explanations", "daily_editions", "models", "papers", "repos"];
      const totals = async () => Object.fromEntries(await Promise.all(tables.map(async (table) => [table, await count(table)])));
      await seed(url);
      expect(output).toContain("[e2e-seed] 23 articles, 2 Daily Briefs");
      expect(process.exitCode).toBeUndefined();
      const first = await totals();
      expect(first).toMatchObject({ posts: 23, digests: 2, models: 3, papers: 3, repos: 2, daily_editions: 1 });
      expect(removed).toHaveBeenCalledWith(".next/cache/fetch-cache");
      await seed(url);
      // Copied tables have no foreign keys, so the first run's explanation stays behind.
      expect(await totals()).toEqual({ ...first, story_explanations: 2 });
    });
  });

  describe("backfill of published dates", () => {
    const backfill = async (database: string | undefined, ...args: string[]) => {
      output = "";
      vi.resetModules();
      vi.stubEnv("DATABASE_URL", database);
      process.argv = ["node", "backfill", ...args];
      await import("@/scripts/backfill-published-dates.mjs");
    };
    const dates = async () =>
      (await race.run(`select slug, published_at from ${SCHEMA}.posts order by slug`)).rows.map((row) => [row.slug, (row.published_at as Date | null)?.toISOString()]);

    beforeEach(async () => {
      await race.run(`truncate ${SCHEMA}.posts, ${SCHEMA}.digests`);
      await race.run(`insert into ${SCHEMA}.posts (slug, title, dek, pillar, body, published_at) values
        ('late', 't', 'd', 'mcp', 'b', '2026-08-21T03:00:00Z'), ('undated', 't', 'd', 'mcp', 'b', null), ('own', 't', 'd', 'mcp', 'b', '2026-01-01T00:00:00Z')`);
      await race.run(`insert into ${SCHEMA}.digests (date, status, blog_post_slug) values
        ('2026-08-16', 'published', 'late'), ('2026-08-17', 'published', 'undated'), ('2026-08-18', 'published', null)`);
    });

    it("only shows the changes unless told to apply them", async () => {
      const before = await dates();
      await backfill(url);
      expect(output).toContain("2 post(s) would change");
      expect(output).toContain("2026-08-21  ->  2026-08-16");
      expect(output).toContain("null  ->  2026-08-17");
      expect(output).toContain("Dry run");
      expect(await dates()).toEqual(before);
    });

    it("sets noon UTC on the digest's day, whatever the server's time zone", async () => {
      await backfill(url.replace("options=", "options=-ctimezone%3DAsia/Tokyo%20"), "--apply");
      expect(output).toContain("Updated 2 post(s)");
      expect(await dates()).toEqual([["late", "2026-08-16T12:00:00.000Z"], ["own", "2026-01-01T00:00:00.000Z"], ["undated", "2026-08-17T12:00:00.000Z"]]);
      await backfill(url, "--apply");
      expect(output).toContain("Nothing to change");
    });

    it("needs a database address", async () => {
      await expect(backfill(undefined)).rejects.toThrow("exit 1");
      expect(output).toContain("DATABASE_URL is not set");
    });

    it.each([
      ["one cause", new Error("password rejected"), "Backfill failed: password rejected"],
      ["several causes", new AggregateError([new Error("refused ::1"), new Error("refused 127.0.0.1")], ""), "Backfill failed: refused ::1; refused 127.0.0.1"],
    ])("names %s of a failed connection", async (_name, error, message) => {
      vi.spyOn(pg.Client.prototype, "connect").mockRejectedValue(error as never);
      vi.spyOn(pg.Client.prototype, "end").mockRejectedValue(new Error("not connected") as never);
      await backfill("postgresql://user@db.example.com/live", "--apply");
      expect(output).toContain(message);
      expect(process.exitCode).toBe(1);
    });
  });
});
