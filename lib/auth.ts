import { createHash, timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";

/** Compares digests, so neither the content nor the length of the secret affects the time taken. */
function safeEqual(a: string, b: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * Cron routes are public URLs, so they must authenticate. Vercel Cron sends
 * `Authorization: Bearer $CRON_SECRET` automatically when CRON_SECRET is set in the
 * project, and manual runs send the same header. Never accept it in the URL: addresses
 * are kept in server and proxy logs.
 *
 * Fails closed: if CRON_SECRET is unset the route is refused rather than left open.
 */
export function authorizeCron(request: Request): { ok: true } | { ok: false; reason: string } {
  const secret = env.cronSecret;
  if (!secret) return { ok: false, reason: "CRON_SECRET is not configured" };

  if (safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return { ok: true };
  return { ok: false, reason: "invalid cron credentials" };
}

/** The admin password, as Basic or Bearer. Used by proxy.ts, the admin page and every admin route. */
export function authorizeAdmin(request: { headers: Pick<Headers, "get"> }): boolean {
  const password = env.adminPassword;
  if (!password) return false;

  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Bearer ")) return safeEqual(header.slice(7), password);
  if (header.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    return safeEqual(decoded.split(":").slice(1).join(":"), password);
  }
  return false;
}

export const ADMIN_REALM = 'Basic realm="Engineerious admin", charset="UTF-8"';
