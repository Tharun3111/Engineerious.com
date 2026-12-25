"use client";

import { useSyncExternalStore } from "react";

import { NEW_READER, readReader, subscribeToReader, type Reader } from "@/lib/reader";

/** The server, and the first paint, see a new reader; the stored choices follow at once. */
export function useReader(): Reader {
  return useSyncExternalStore(subscribeToReader, readReader, () => NEW_READER);
}
