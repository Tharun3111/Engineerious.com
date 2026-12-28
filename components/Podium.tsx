import type { ReactNode } from "react";

/** One of the first three in a ranked list. */
export function PodiumCard({ label, note, number, unit, id, children }: {
  /** Why it is here. */
  label: string;
  note?: string | null;
  number: number;
  /** What the number counts. A place in the list needs no more than the number. */
  unit?: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <li id={id} className="card card-hover story">
      <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[14px] text-muted">
        <span className="font-semibold text-fg">{label}</span>
        {note && <span>{note}</span>}
      </p>
      <p className="mb-3 mt-4 flex flex-wrap items-baseline gap-x-2 text-[14px] text-muted">
        <span className="font-display text-[36px] leading-none text-fg tabular-nums">{number}</span>
        {unit}
      </p>
      {children}
    </li>
  );
}

/** Sets how long the bar over an index row is, as a share of the longest. */
export const barShare = (value: number, most: number) => ({ "--share": most > 0 ? Math.max(0, value) / most : 0 }) as React.CSSProperties;
