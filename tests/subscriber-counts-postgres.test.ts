import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const SCHEMA = "subscriber_tests";
const url = vi.hoisted(() => {
  const base = process.env.TEST_DATABASE_URL;
  const scoped = base ? `${base}${base.includes("?") ? "&" : "?"}options=-csearch_path%3Dsubscriber_tests,public` : undefined;
  if (scoped) process.env.DATABASE_URL = scoped;
  return scoped;
});
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb) };
});

import { subscribers } from "@/db/schema";
import { getDb } from "@/lib/db";
import { getSubscriberCounts, getSubscriberDeliveryQueue } from "@/lib/subscriber-queries";

describe.skipIf(!url)("subscriber reads", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    await pool.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA}; create table ${SCHEMA}.subscribers (like public.subscribers including all);`);
  });
  afterAll(async () => {
    await pool.query(`drop schema ${SCHEMA} cascade`);
    await pool.end();
  });

  it("counts active readers and this week's signups", async () => {
    const now = new Date("2026-12-25T12:00:00Z");
    expect(await getSubscriberCounts(now)).toEqual({ active: 0, joinedThisWeek: 0 });
    const at = (days: number) => new Date(now.getTime() - days * 86_400_000);
    await getDb().insert(subscribers).values([
      { email: "a@example.com", subscribedAt: at(1) }, { email: "b@example.com", subscribedAt: at(7) }, { email: "c@example.com", subscribedAt: at(8) },
      { email: "d@example.com", subscribedAt: at(2), unsubscribedAt: at(1) },
    ]);
    expect(await getSubscriberCounts(now)).toEqual({ active: 3, joinedThisWeek: 3 });
  });

  it("returns nothing in an outage", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const cause of [new Error("down"), "odd"]) {
      vi.mocked(getDb).mockImplementationOnce(() => { throw cause; });
      expect(await getSubscriberCounts()).toBeNull();
    }
    expect(log.mock.calls.map(([, message]) => message)).toEqual(["down", "odd"]);
  });

  it("lists active readers that the mail service does not have yet, newest first", async () => {
    const attempted = new Date("2026-12-25T09:00:00Z");
    await getDb().update(subscribers).set({ resendContactId: "contact-1" }).where(eq(subscribers.email, "c@example.com"));
    await getDb().update(subscribers).set({ resendSyncAttemptedAt: attempted, resendSyncError: "timeout" }).where(eq(subscribers.email, "b@example.com"));
    const queue = await getSubscriberDeliveryQueue();
    expect(queue).toMatchObject({ total: 2, error: null });
    expect(queue.subscribers.map(({ email, resendSyncAttemptedAt, resendSyncError }) => [email, resendSyncAttemptedAt, resendSyncError])).toEqual([
      ["a@example.com", null, null], ["b@example.com", attempted.toISOString(), "timeout"],
    ]);
    expect((await getSubscriberDeliveryQueue(-5)).subscribers).toHaveLength(1);
  });

  it("reports an outage in the delivery list", async () => {
    for (const [cause, error] of [[new Error("down"), "down"], ["odd", "Subscriber delivery status is unavailable."]]) {
      vi.mocked(getDb).mockImplementationOnce(() => { throw cause; });
      expect(await getSubscriberDeliveryQueue()).toEqual({ subscribers: [], total: 0, error });
    }
  });
});
