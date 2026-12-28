import type { StoryTopic } from "@/lib/story-topics";

const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

/** A small calendar page, with the day's topics along its top edge. The full date is always given in words beside it. */
export function DateLeaf({ date, topics }: { date: string; topics: readonly StoryTopic[] }) {
  return (
    <div aria-hidden="true" className="date-leaf">
      <div className="date-topics">
        {(topics.length > 0 ? topics : ["plain"]).map((topic) => <span key={topic} data-topic={topic} />)}
      </div>
      <span className="text-[14px] font-medium leading-none text-muted">{month.format(new Date(date))}</span>
      <span className="font-display text-[30px] leading-none tabular-nums">{Number(date.slice(-2))}</span>
    </div>
  );
}
