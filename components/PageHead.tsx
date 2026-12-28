import type { ReactNode } from "react";

import { CutNumber } from "@/components/CutNumber";
import type { Paper } from "@/lib/day-paper";

/**
 * The top of every page: a sheet hanging from the header. It is coloured only when the
 * page is about one topic, so that colour never stops meaning something.
 */
export function PageHead({ topic, aside, foot, children }: {
  topic?: Paper;
  aside?: ReactNode;
  /** Filters and other choices, on the same sheet below a fold. */
  foot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <header>
      <div data-topic={topic} className={topic ? "hung head-sheet paper" : "hung head-sheet"}>
        <div className="page-head">
          <div>{children}</div>
          {aside}
        </div>
        {foot && <div className="head-foot">{foot}</div>}
      </div>
      <div aria-hidden="true" className="edges" />
    </header>
  );
}

/** How many things the page lists, cut through its sheet. Nothing is cut for an empty list. */
export function HeadCount({ value, label, inside }: { value: number; label: string; inside: readonly Paper[] }) {
  if (value === 0) return null;
  return (
    <p className="head-count">
      <CutNumber value={value} inside={inside} />
      <span className="sr-only">{value} </span>
      {label}
    </p>
  );
}
