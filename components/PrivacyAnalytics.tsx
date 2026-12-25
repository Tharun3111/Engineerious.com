"use client";

import { pageview } from "@vercel/analytics";
import { Analytics } from "@vercel/analytics/next";
import { useEffect } from "react";

import { isReturnVisit, RETURN_PATH } from "@/lib/visits";

const ANALYTICS_BASE_URL = "https://engineerious.com";

export type PrivacyAnalyticsEvent = {
  type: "pageview" | "event";
  url: string;
};

/**
 * Pageviews are the entire analytics contract. Fail closed on custom events or
 * malformed URLs, remove query/hash data, and keep the private desk invisible.
 */
export function sanitizeAnalyticsEvent(event: PrivacyAnalyticsEvent): PrivacyAnalyticsEvent | null {
  if (event.type !== "pageview") return null;

  try {
    const absolute = /^https?:\/\//i.test(event.url);
    const url = new URL(event.url, ANALYTICS_BASE_URL);
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) return null;

    return {
      ...event,
      url: absolute ? `${url.origin}${url.pathname}` : url.pathname,
    };
  } catch {
    return null;
  }
}

/** After the page's own view, which carries the referring site. */
const RETURN_DELAY_MS = 2_000;

/** Global Privacy Control and Do Not Track both mean: do not count me. */
const optedOut = () =>
  (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true || navigator.doNotTrack === "1";

export function PrivacyAnalytics() {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      // Reading window.localStorage can itself throw when storage is blocked.
      const storage = { getItem: (key: string) => localStorage.getItem(key), setItem: (key: string, value: string) => localStorage.setItem(key, value) };
      if (isReturnVisit({ storage, optedOut: optedOut() }, new Date())) pageview({ route: RETURN_PATH, path: RETURN_PATH });
    }, RETURN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return <Analytics beforeSend={sanitizeAnalyticsEvent} />;
}
