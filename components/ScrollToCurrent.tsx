"use client";

import type { ReactNode } from "react";

const EDGE = 16;

function showCurrent(row: HTMLElement | null) {
  const current = row?.querySelector<HTMLElement>("[aria-current]");
  if (row && current) row.scrollLeft = current.offsetLeft - EDGE;
}

/** Links in one row that scrolls sideways on a phone. It opens with the current one in view. */
export function ScrollToCurrent({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  return <nav ref={showCurrent} aria-label={label} className={`relative ${className}`}>{children}</nav>;
}
