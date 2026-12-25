import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import type { Database } from "@/lib/db";

/**
 * A real database where one change can slip in just before a matching statement, the
 * way a second visitor or a second run would. A planned change happens once unless told otherwise.
 */
export function raceDatabase(connectionString: string) {
  const pool = new Pool({ connectionString });
  const query = pool.query.bind(pool) as unknown as (text: unknown, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  let planned: { pattern: RegExp; change: string | Error; times: number } | null = null;

  pool.query = (async (text: unknown, values?: unknown[]) => {
    const statement = typeof text === "string" ? text : (text as { text: string }).text;
    if (planned?.pattern.test(statement)) {
      const { change } = planned;
      if (--planned.times === 0) planned = null;
      if (change instanceof Error) throw change;
      await query(change);
    }
    return query(text, values);
  }) as unknown as typeof pool.query;

  return {
    db: drizzle(pool) as unknown as Database,
    run: query,
    /** Runs `change` (SQL), or fails with it (an Error), instead of letting the statement go first. */
    before(pattern: RegExp, change: string | Error, times = 1) {
      planned = { pattern, change, times };
    },
    /** Creates empty copies of the named tables in their own schema. */
    async open(schema: string, tables: string[]) {
      await query(`drop schema if exists ${schema} cascade; create schema ${schema}; ${tables.map((name) => `create table ${schema}.${name} (like public.${name} including all);`).join(" ")}`);
    },
    async close(schema: string) {
      await query(`drop schema ${schema} cascade`);
      await pool.end();
    },
  };
}
