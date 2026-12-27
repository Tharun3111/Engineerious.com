import { FlatNumber } from "@/components/CutNumber";
import { cutFor } from "@/lib/day-paper";

/** The day a story broke, cut from its topic's paper. The words beside it say the same. */
export function DayChip({ date, topics }: { date: string; topics: readonly string[] }) {
  const { paper, inside } = cutFor([{ topics }]);
  return (
    <span data-topic={paper} className="day-chip" aria-hidden="true">
      <FlatNumber value={Number(date.slice(8, 10))} inside={inside} paper={paper} />
    </span>
  );
}
