"use client";

import { useSyncExternalStore } from "react";

const never = () => () => undefined;

function localDate(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}

/** Today where the reader is. The server only knows the date in UTC, which can be a day ahead or behind. */
export const useToday = (serverToday: string): string => useSyncExternalStore(never, localDate, () => serverToday);
