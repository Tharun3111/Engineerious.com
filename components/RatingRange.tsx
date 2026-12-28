import type { Rating } from "@/lib/models";

export type Scale = { min: number; max: number };

/** One scale for every bar on a page, so their positions can be compared. */
export function ratingScale(ratings: (Rating | null)[]): Scale {
  const known = ratings.filter((rating) => rating !== null);
  if (known.length === 0) return { min: 0, max: 1 };
  const min = Math.min(...known.map(({ lower }) => lower));
  const max = Math.max(...known.map(({ upper }) => upper));
  return { min, max: Math.max(max, min + 1) };
}

/** A rating drawn as the range it could really be in, not as one exact point. */
export function RatingRange({ rating, scale }: { rating: Rating | null; scale: Scale }) {
  if (!rating) return <span className="text-[14px] text-muted">Not rated</span>;
  const at = (value: number) => ((value - scale.min) / (scale.max - scale.min)) * 100;
  return (
    <span className="block">
      <span className="flex items-baseline gap-2">
        <span className="text-[14px] font-medium">{rating.rating}</span>
        <span className="text-[14px] text-muted">
          <span className="sr-only">likely between </span>
          {rating.lower}–{rating.upper}
        </span>
      </span>
      <span aria-hidden="true" data-topic="models" className="relative mt-2 block h-2 rounded-full bg-surface-2">
        <span
          className="absolute inset-y-0 min-w-1.5 rounded-full bg-[color-mix(in_srgb,var(--p),var(--ink)_22%)]"
          style={{ left: `${Math.min(at(rating.lower), 98)}%`, width: `${at(rating.upper) - at(rating.lower)}%` }}
        />
      </span>
    </span>
  );
}
