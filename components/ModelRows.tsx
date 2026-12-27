import Link from "next/link";

import { RatingRange, type Scale } from "@/components/RatingRange";
import type { Ranked } from "@/lib/model-choose";
import { formatPrice, formatTokens, labName } from "@/lib/models";

const CELL_LABEL = "mb-1 block text-[14px] text-muted md:sr-only";
const COLUMNS = "md:grid-cols-[minmax(0,2.2fr)_minmax(0,2fr)_minmax(0,1fr)_minmax(0,0.8fr)]";

/** Models as rows with a tick box each, inside the comparison form. */
export function ModelRows({ entries, scale }: { entries: Ranked[]; scale: Scale }) {
  return (
    <div className="card overflow-hidden">
      <div aria-hidden="true" className={`hidden gap-6 border-b border-rule py-3 pl-14 pr-5 text-[14px] text-muted md:grid ${COLUMNS}`}>
        <span>Model</span>
        <span>Rating and likely range</span>
        <span>Per 1,000 questions</span>
        <span>Reads up to</span>
      </div>
      <ul className="divide-y divide-rule">
        {entries.map(({ model, rating, cost }) => (
          <li key={model.slug} className="flex gap-1 py-4 pl-2 pr-4 sm:pr-5">
            <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
              <input type="checkbox" name="m" value={model.slug} className="h-[18px] w-[18px] accent-accent" />
              <span className="sr-only">Compare {model.name}</span>
            </label>
            <div className={`grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-4 ${COLUMNS}`}>
              <div className="col-span-2 min-w-0 md:col-span-1">
                <h3 className="text-[16px] font-semibold leading-6">
                  <Link href={`/models/${model.slug}`} className="-my-2.5 inline-block py-2.5 hover:text-accent hover:underline">{model.name}</Link>
                </h3>
                <p className="text-[14px] leading-5 text-muted">
                  {[labName(model.lab), model.openWeights && "open", model.status === "preview" && "preview", model.status === "retired" && "retired"].filter(Boolean).join(", ")}
                </p>
              </div>
              <div className="col-span-2 md:col-span-1">
                <span className={CELL_LABEL}>Rating and likely range</span>
                <RatingRange rating={rating} scale={scale} />
              </div>
              <div>
                <span className={CELL_LABEL}>Per 1,000 questions</span>
                {cost === null ? <span className="text-[14px] text-muted">No list price</span> : <span className="text-[14px]">{formatPrice(cost)}</span>}
              </div>
              <div>
                <span className={CELL_LABEL}>Reads up to</span>
                <span className="text-[14px]">{formatTokens(model.contextTokens)}</span>
                <span className="text-[14px] text-muted"> tokens</span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
