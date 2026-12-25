import Link from "next/link";

import type { ModelNews } from "@/lib/model-queries";
import { formatPrice, formatTokens, type ModelChange } from "@/lib/models";
import { longDate } from "@/lib/time";

const pair = ([input, output]: [number, number]) => `${formatPrice(input)} in, ${formatPrice(output)} out`;

export function describeChange(change: ModelChange): string {
  switch (change.kind) {
    case "added":
      return "Now available";
    case "retired":
      return "Being retired";
    case "price": {
      const [before, after] = [change.from, change.to].map(([input, output]) => input + output / 2);
      return `Price ${after < before ? "cut" : after > before ? "rise" : "change"} per million tokens: ${pair(change.from)} → ${pair(change.to)}`;
    }
    case "context":
      return `Reads up to ${formatTokens(change.to)} tokens, was ${formatTokens(change.from)}`;
  }
}

/** Dated changes we recorded ourselves, day by day. `named` adds which model each is about. */
export function ModelChanges({ news, named = false }: { news: ModelNews[]; named?: boolean }) {
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {news.map(({ model, change }) => (
        <li key={`${model.slug} ${change.date} ${change.kind}`} className="py-3 text-[15px] leading-6">
          {named && (
            <Link href={`/models/${model.slug}`} className="mr-2 font-semibold hover:text-accent hover:underline">{model.name}</Link>
          )}
          <span>{describeChange(change)}</span>
          <time dateTime={change.date} className="block text-[13.5px] text-muted">{longDate(change.date)}</time>
        </li>
      ))}
    </ul>
  );
}
