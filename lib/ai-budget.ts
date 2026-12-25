import { eq, sql } from "drizzle-orm";

import { aiSpend } from "@/db/schema";
import type { Database } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * Takes `amount` out of today's budget, or returns false. One statement, so parallel
 * calls and overlapping runs cannot spend past the cap between them. `share` lets a job
 * that runs early in the day leave the rest for later ones.
 */
export async function reserveSpend(db: Database, day: string, amount: number, share = 1): Promise<boolean> {
  const cap = Math.round(env.explainDailyBudgetUsd * 1_000_000 * share);
  if (amount > cap) return false;
  const rows = await db
    .insert(aiSpend)
    .values({ day, microUsd: amount })
    .onConflictDoUpdate({
      target: aiSpend.day,
      set: { microUsd: sql`${aiSpend.microUsd} + ${amount}` },
      setWhere: sql`${aiSpend.microUsd} + ${amount} <= ${cap}`,
    })
    .returning({ day: aiSpend.day });
  return rows.length > 0;
}

/** Gives back what a call turned out not to cost. */
export async function refundSpend(db: Database, day: string, amount: number): Promise<void> {
  await db.update(aiSpend).set({ microUsd: sql`${aiSpend.microUsd} - ${amount}` }).where(eq(aiSpend.day, day));
}
