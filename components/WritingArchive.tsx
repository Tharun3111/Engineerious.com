"use client";

import { useId, useMemo, useState } from "react";

import { EntryTable } from "@/components/EntryTable";
import {
  EMPTY_QUERY,
  archiveYears,
  filterArchive,
  paginate,
  type ArchiveQuery,
  type ArchiveRow,
} from "@/lib/content/archive-filter";
import { PILLARS } from "@/lib/pillars";

const FORMATS = [
  { value: "article", label: "Articles" },
  { value: "field_note", label: "Field notes" },
  { value: "model_note", label: "Model notes" },
] as const;

/**
 * Search and filters over every published entry. Filtering happens in the
 * browser over rows the server already loaded, so the archive needs no API and
 * keeps EntryTable's data-feed-state contract.
 */
export function WritingArchive({ rows, emptyMessage }: { rows: ArchiveRow[]; emptyMessage: string }) {
  const [query, setQueryState] = useState<ArchiveQuery>(EMPTY_QUERY);
  const [page, setPage] = useState(1);
  // Any filter change starts back at page 1.
  const setQuery = (next: ArchiveQuery | ((q: ArchiveQuery) => ArchiveQuery)) => {
    setQueryState(next);
    setPage(1);
  };
  const years = useMemo(() => archiveYears(rows), [rows]);
  const results = useMemo(() => filterArchive(rows, query), [rows, query]);
  const filtering = Object.values(query).some(Boolean);
  const view = paginate(results, page);
  const id = useId();
  const set = (key: keyof ArchiveQuery) => (value: string) => setQuery((q) => ({ ...q, [key]: value }));

  // No entries at all: the honest empty state, not a search form over nothing.
  if (rows.length === 0) return <EntryTable posts={[]} emptyMessage={emptyMessage} />;

  return (
    <div className="space-y-4">
      <form role="search" aria-label="Search writing" className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]" onSubmit={(e) => e.preventDefault()}>
        <label className="block">
          <span className="sr-only">Search writing</span>
          <input
            type="search"
            className="field"
            placeholder="Search titles, summaries, tags"
            value={query.q}
            onChange={(e) => set("q")(e.target.value)}
          />
        </label>
        <Select label="Pillar" value={query.pillar} onChange={set("pillar")} all="All pillars"
          options={PILLARS.map((p) => ({ value: p.slug, label: p.name }))} />
        <Select label="Format" value={query.format} onChange={set("format")} all="All formats" options={[...FORMATS]} />
        <Select label="Year" value={query.year} onChange={set("year")} all="All years"
          options={years.map((y) => ({ value: String(y), label: String(y) }))} />
      </form>

      <div className="flex items-center justify-between gap-4 font-mono text-[12px] text-muted">
        <p id={`${id}-count`} role="status" aria-live="polite">
          {results.length} of {rows.length} {rows.length === 1 ? "entry" : "entries"}
        </p>
        {filtering && (
          <button type="button" className="underline" onClick={() => setQuery(EMPTY_QUERY)}>
            Clear filters
          </button>
        )}
      </div>

      <EntryTable posts={view.rows} emptyMessage="Nothing matches those filters. Clear them to see every entry." />

      {view.pages > 1 && (
        <nav aria-label="Archive pages" className="flex items-center justify-between gap-4 font-mono text-[12px]">
          <button type="button" className="btn btn-secondary btn-sm" disabled={view.page === 1} onClick={() => setPage(view.page - 1)}>
            ← Newer
          </button>
          <span className="text-muted">
            Page {view.page} of {view.pages}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={view.page === view.pages}
            onClick={() => setPage(view.page + 1)}
          >
            Older →
          </button>
        </nav>
      )}
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  all,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  all: string;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
