/**
 * Whether people come back, without knowing who they are. The browser remembers only
 * the last day it visited. On a later day it sends one page view for this made-up
 * address, which carries no identifier and nothing about earlier visits. /privacy
 * describes this, so change both together.
 */
export const RETURN_PATH = "/-/returning";
export const VISIT_KEY = "engineerious-last-visit";

type Browser = { storage: Pick<Storage, "getItem" | "setItem">; optedOut: boolean };

/** True once a day for a browser that has been here on an earlier day. Records today. */
export function isReturnVisit({ storage, optedOut }: Browser, now: Date): boolean {
  if (optedOut) return false;
  const today = now.toISOString().slice(0, 10);
  try {
    const last = storage.getItem(VISIT_KEY);
    if (last === today) return false;
    storage.setItem(VISIT_KEY, today);
    return last !== null && /^\d{4}-\d{2}-\d{2}$/.test(last) && last < today;
  } catch {
    return false;
  }
}
