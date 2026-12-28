"use client";

import { useSyncExternalStore } from "react";

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

/** What follows "#" in the address. Browsers never send that part to a server. */
export const useHash = (): string => useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => "");
