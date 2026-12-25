import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { Client } from "pg";

const CONNECT_TIMEOUT_MS = 30_000;
const QUERY_TIMEOUT_MS = 120_000;

/** The old site keeps serving during a build, so an automatic update may only add things. */
const REMOVES_OR_REWRITES = /\b(drop\s+(table|column|schema|type|view)|truncate|delete\s+from|rename\s+(to|column)|set\s+data\s+type)\b/i;

interface Options {
  vercelEnv: string | undefined;
  databaseUrl: string | undefined;
  folder?: string;
  log?: (line: string) => void;
}

function reason(error: unknown): string {
  const { message, cause } = error as Error;
  return cause instanceof Error ? cause.message : message;
}

async function lastApplied(client: Client): Promise<number> {
  const journal = await client.query("select to_regclass('drizzle.__drizzle_migrations') is not null as found");
  if (!journal.rows[0].found) return 0;
  const last = await client.query("select coalesce(max(created_at), 0) as at from drizzle.__drizzle_migrations");
  return Number(last.rows[0].at);
}

/**
 * Applies pending migrations before a production build. Returns false to stop the
 * deploy, which leaves the current site live. All pending migrations share one
 * transaction, so a failure changes nothing.
 */
export async function runDeployMigrations({
  vercelEnv,
  databaseUrl,
  folder = "db/migrations",
  log = (line) => console.log(`[db-deploy] ${line}`),
}: Options): Promise<boolean> {
  if (!vercelEnv) {
    log("VERCEL_ENV is not set. This step is for Vercel builds; elsewhere use npm run db:migrate.");
    return false;
  }
  if (vercelEnv !== "production") {
    log(`Skipped: ${vercelEnv} builds never change the database.`);
    return true;
  }
  if (!databaseUrl) {
    log("DATABASE_URL is not set, so the database cannot be updated.");
    return false;
  }

  let client: Client | undefined;
  try {
    client = new Client({
      connectionString: databaseUrl,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
    });
    // Without a listener, a connection dropped between queries would crash the process.
    client.on("error", (error) => log(`Connection lost: ${error.message}`));
    await client.connect();

    const applied = await lastApplied(client);
    const pending = readMigrationFiles({ migrationsFolder: folder }).filter((entry) => entry.folderMillis > applied);
    if (pending.length === 0) {
      log("Database is already up to date.");
      return true;
    }
    if (pending.some((entry) => entry.sql.some((statement) => REMOVES_OR_REWRITES.test(statement)))) {
      log("Stopped: a pending migration removes or rewrites data. Review it, run npm run db:migrate by hand, then redeploy.");
      return false;
    }
    await migrate(drizzle(client), { migrationsFolder: folder });
    log(`Applied ${pending.length} migration(s).`);
    return true;
  } catch (error) {
    log(`Failed, so the deploy stops here: ${reason(error)}`);
    return false;
  } finally {
    await client?.end();
  }
}
