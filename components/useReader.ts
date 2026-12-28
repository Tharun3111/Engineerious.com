"use client";

import { useSyncExternalStore } from "react";

import { NEW_READER, readReader, subscribeToReader, type Reader } from "@/lib/reader";

const never = () => () => undefined;

/** False until the browser's own storage has been read, so "nothing saved" is never a guess. */
export const useStorageRead = (): boolean => useSyncExternalStore(never, () => true, () => false);

/** The server, and the first paint, see a new reader; the stored choices follow at once. */
export function useReader(): Reader {
  return useSyncExternalStore(subscribeToReader, readReader, () => NEW_READER);
}
