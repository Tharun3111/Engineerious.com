import type { ReactNode } from "react";

import type { Paper } from "@/lib/day-paper";

/**
 * The top of every page: a sheet hanging from the header. It is coloured only when the
 * page is about one topic, so that colour never stops meaning something.
 */
export function PageHead({ topic, aside, children }: { topic?: Paper; aside?: ReactNode; children: ReactNode }) {
  return (
    <header>
      <div data-topic={topic} className={`hung page-head ${topic ? "paper" : ""}`}>
        <div>{children}</div>
        {aside}
      </div>
      <div aria-hidden="true" className="edges" />
    </header>
  );
}
