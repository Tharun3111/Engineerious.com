/**
 * Whether people come back, without knowing who they are. The browser remembers only
 * the last two days it visited. On a later day it sends one page view for this made-up
 * address, which carries no identifier and nothing about earlier visits. /privacy
 * describes this, so change both together.
 */
export const RETURN_PATH = "/-/returning";
export const VISIT_KEY = "engineerious-last-visit";
/** The day visited before that one, so /calendar can still say what was missed after today is recorded. */
export const EARLIER_VISIT_KEY = "engineerious-earlier-visit";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Browser = { storage: Pick<Storage, "getItem" | "setItem">; optedOut: boolean };

/** True once a day for a browser that has been here on an earlier day. Records today. */
export function isReturnVisit({ storage, optedOut }: Browser, now: Date): boolean {
  if (optedOut) return false;
  const today = now.toISOString().slice(0, 10);
  try {
    const last = storage.getItem(VISIT_KEY);
    if (last === today) return false;
    const returning = last !== null && DATE.test(last) && last < today;
    if (returning) storage.setItem(EARLIER_VISIT_KEY, last);
    storage.setItem(VISIT_KEY, today);
    return returning;
  } catch {
    return false;
  }
}

/** The last day before today that this browser was here, if it knows. */
export function lastVisitBefore(storage: Pick<Storage, "getItem">, today: string): string | null {
  try {
    return [VISIT_KEY, EARLIER_VISIT_KEY].map((key) => storage.getItem(key)).find((date) => date !== null && DATE.test(date) && date < today) ?? null;
  } catch {
    return null;
  }
}
