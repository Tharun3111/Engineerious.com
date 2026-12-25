import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { runDeployMigrations } from "@/lib/deploy-migrations";
import vercel from "@/vercel.json";

const base = process.env.TEST_DATABASE_URL;
const DATABASE = `deploy_${process.pid}_test`;
const REAL = "db/migrations";

const root = mkdtempSync(join(tmpdir(), "deploy-migrations-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Writes a migration folder holding the given SQL files, oldest first. */
let folders = 0;
function folderOf(...files: string[]): string {
  const folder = join(root, `m${folders++}`);
  mkdirSync(join(folder, "meta"), { recursive: true });
  const entries = files.map((sql, idx) => {
    writeFileSync(join(folder, `000${idx}_step.sql`), sql);
    return { idx, version: "7", when: 1000 + idx, tag: `000${idx}_step`, breakpoints: true };
  });
  writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify({ version: "7", dialect: "postgresql", entries }));
  return folder;
}

const lines: string[] = [];
const log = (line: string) => lines.push(line);
beforeEach(() => {
  lines.length = 0;
});

describe("when the database must not be touched", () => {
  const databaseUrl = "postgresql://nobody@127.0.0.1:1/never_test";

  it.each(["preview", "development"])("skips %s builds without connecting", async (vercelEnv) => {
    expect(await runDeployMigrations({ vercelEnv, databaseUrl, log })).toBe(true);
    expect(lines).toEqual([`Skipped: ${vercelEnv} builds never change the database.`]);
  });

  it.each([undefined, ""])("stops when the environment is unknown (%j)", async (vercelEnv) => {
    expect(await runDeployMigrations({ vercelEnv, databaseUrl, log })).toBe(false);
    expect(lines[0]).toContain("npm run db:migrate");
  });

  it.each([undefined, ""])("stops a production build with no database address (%j)", async (missing) => {
    expect(await runDeployMigrations({ vercelEnv: "production", databaseUrl: missing, log })).toBe(false);
    expect(lines).toEqual(["DATABASE_URL is not set, so the database cannot be updated."]);
  });

  it("stops when the database is unreachable, without printing the password", async () => {
    const secret = "postgresql://owner:hunter2@127.0.0.1:1/never_test";
    expect(await runDeployMigrations({ vercelEnv: "production", databaseUrl: secret, log })).toBe(false);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Failed, so the deploy stops here: /);
    expect(lines[0]).not.toContain("hunter2");
  });

  it("stops on a malformed address, without printing it", async () => {
    const malformed = "postgresql://owner:hunter2@bad host:x/never_test";
    expect(await runDeployMigrations({ vercelEnv: "production", databaseUrl: malformed, log })).toBe(false);
    expect(lines.join()).not.toContain("hunter2");
  });

  it("stops cleanly when the server hangs up", async () => {
    const server: Server = createServer((socket) => socket.destroy());
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as { port: number };
    const databaseUrl = `postgresql://owner@127.0.0.1:${port}/never_test`;
    expect(await runDeployMigrations({ vercelEnv: "production", databaseUrl, log })).toBe(false);
    server.close();
  });
});

describe("the Vercel build", () => {
  it("updates the database before building, and stops if that fails", () => {
    expect(vercel.buildCommand).toBe("npm run db:deploy && npm run build");
    const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
    expect(scripts["db:deploy"]).toBe("tsx scripts/db-deploy.ts");
  });

  describe("entry script", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it("sets a failing exit code only when the update fails", async () => {
      const print = vi.spyOn(console, "log").mockImplementation(() => undefined);
      vi.stubEnv("VERCEL_ENV", "preview");
      const { main } = await import("@/scripts/db-deploy");
      await main();
      expect(process.exitCode).toBeUndefined();
      expect(print).toHaveBeenCalledWith("[db-deploy] Skipped: preview builds never change the database.");

      vi.stubEnv("VERCEL_ENV", "production");
      vi.stubEnv("DATABASE_URL", "");
      await main();
      expect(process.exitCode).toBe(1);
    });
  });
});

describe.skipIf(!base)("against Postgres", () => {
  let admin: Client;
  let client: Client;
  let databaseUrl: string;

  beforeAll(async () => {
    admin = new Client({ connectionString: base });
    await admin.connect();
    const url = new URL(base!);
    url.pathname = `/${DATABASE}`;
    databaseUrl = url.toString();
  });
  afterAll(() => admin.end());
  beforeEach(async () => {
    await admin.query(`drop database if exists ${DATABASE} with (force)`);
    await admin.query(`create database ${DATABASE}`);
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
  });
  afterEach(async () => {
    await client.end();
    await admin.query(`drop database ${DATABASE} with (force)`);
  });

  const deploy = (folder?: string) => runDeployMigrations({ vercelEnv: "production", databaseUrl, folder, log });
  const exists = async (table: string) =>
    (await client.query("select to_regclass($1) is not null as found", [table])).rows[0].found as boolean;
  const journal = async () =>
    (await client.query("select created_at::int as at from drizzle.__drizzle_migrations order by 1")).rows.map((row) => row.at);

  it("creates everything on an empty database, then has nothing left to do", async () => {
    const folder = folderOf("create table a (id int);--> statement-breakpoint\ncreate index a_id on a (id);", "create table b (id int);");
    expect(await deploy(folder)).toBe(true);
    expect(await exists("a_id")).toBe(true);
    expect(await exists("b")).toBe(true);
    expect(await deploy(folder)).toBe(true);
    expect(lines).toEqual(["Applied 2 migration(s).", "Database is already up to date."]);
    expect(await journal()).toEqual([1000, 1001]);
  });

  it("adds only the newest real migration to a database already at 0012", async () => {
    const before = join(root, "before");
    cpSync(REAL, before, { recursive: true });
    const path = join(before, "meta/_journal.json");
    const full = JSON.parse(readFileSync(path, "utf8"));
    const kept = full.entries.filter((entry: { idx: number }) => entry.idx <= 12);
    writeFileSync(path, JSON.stringify({ ...full, entries: kept }));
    await migrate(drizzle(client), { migrationsFolder: before });
    await client.query(
      "insert into stories (slug, title, publisher_count, rank_weight, first_published_at, last_published_at) values ('kept', 'Kept', 1, 1, now(), now())",
    );
    expect(await exists("models")).toBe(false);

    expect(await deploy()).toBe(true);
    expect(lines).toEqual([`Applied ${full.entries.length - 13} migration(s).`]);
    expect(await exists("models")).toBe(true);
    expect((await client.query("select slug from stories")).rows).toEqual([{ slug: "kept" }]);
    expect(await deploy()).toBe(true);
    expect(lines.at(-1)).toBe("Database is already up to date.");
  });

  it("changes nothing when a later migration fails", async () => {
    const folder = folderOf("create table a (id int);", "create table b (id missing_type);");
    expect(await deploy(folder)).toBe(false);
    expect(lines).toEqual(['Failed, so the deploy stops here: type "missing_type" does not exist']);
    expect(await exists("a")).toBe(false);
    expect(await journal()).toEqual([]);
  });

  it.each([
    "drop table a;",
    "ALTER TABLE a DROP COLUMN id;",
    "truncate a;",
    "delete\n from a;",
    "alter table a rename to z;",
    "alter table a rename column id to z;",
    "alter table a alter column id set data type text;",
  ])("refuses to run %j by itself", async (statement) => {
    await client.query("create table a (id int); insert into a values (7)");
    expect(await deploy(folderOf("create table b (id int);", statement))).toBe(false);
    expect(lines[0]).toMatch(/^Stopped: .*npm run db:migrate by hand/);
    expect((await client.query("select id from a")).rows).toEqual([{ id: 7 }]);
    expect(await exists("b")).toBe(false);
  });

  it("ignores a data-removing migration that was already applied by hand", async () => {
    const folder = folderOf("create table a (id int);", "drop table a;", "create table c (id int);");
    await migrate(drizzle(client), { migrationsFolder: folderOf("create table a (id int);", "drop table a;") });
    expect(await deploy(folder)).toBe(true);
    expect(await exists("c")).toBe(true);
  });

  it("does nothing when older code is redeployed", async () => {
    await deploy(folderOf("create table a (id int);", "create table b (id int);"));
    expect(await deploy(folderOf("create table a (id int);"))).toBe(true);
    expect(lines.at(-1)).toBe("Database is already up to date.");
    expect(await exists("b")).toBe(true);
  });

  it("applies each migration once when two deploys overlap", async () => {
    const folder = folderOf("create table a (id int);", "create table b (id int);");
    const results = await Promise.all([deploy(folder), deploy(folder)]);
    expect(results).toContain(true);
    expect(await journal()).toEqual([1000, 1001]);
    expect(await deploy(folder)).toBe(true);
  });

  it("stops when the migration folder is missing", async () => {
    expect(await deploy(join(root, "nowhere"))).toBe(false);
    expect(lines[0]).toContain("_journal.json");
  });

  it("reports a connection that drops partway", async () => {
    const folder = folderOf("select pg_terminate_backend(pg_backend_pid());");
    expect(await deploy(folder)).toBe(false);
    expect(lines.at(-1)).toMatch(/^Failed, so the deploy stops here: /);
  });
});
