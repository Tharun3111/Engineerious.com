import type { ReactNode } from "react";

import { CutNumber } from "@/components/CutNumber";
import type { Paper } from "@/lib/day-paper";

/**
 * One of the first three in a ranked list. The first is printed on its topic's paper and
 * the others on a tint of it. The list around them sets the topic.
 */
export function PodiumCard({ topic, first, label, note, number, unit, id, children }: {
  topic: Paper;
  first: boolean;
  /** Why it is here, on the stub. */
  label: string;
  note?: string | null;
  number: number;
  /** What the number counts. A place in the list needs no more than the number. */
  unit?: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <li id={id} data-topic={topic} className={`scroll-mt-6 ${first ? "ticket ticket-lead" : "ticket"}`}>
      <p className="ticket-stub paper">
        <span>{label}</span>
        {note && <span>{note}</span>}
      </p>
      <div className={first ? "ticket-sheet paper" : "ticket-sheet"}>
        <p className="mb-5 flex flex-wrap items-end gap-x-3 gap-y-1 text-[14px] font-medium leading-5">
          <CutNumber value={number} inside={["plain"]} />
          <span className="sr-only">{number}</span>
          {unit}
        </p>
        {children}
      </div>
    </li>
  );
}

/** Sets how long the bar over an index row is, as a share of the longest. */
export const barShare = (value: number, most: number) => ({ "--share": most > 0 ? Math.max(0, value) / most : 0 }) as React.CSSProperties;
