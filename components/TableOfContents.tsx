import { TOC_MIN_ENTRIES, type TocEntry } from "@/lib/content/toc";

export function TableOfContents({ entries }: { entries: TocEntry[] }) {
  if (entries.length < TOC_MIN_ENTRIES) return null;

  return (
    <nav aria-labelledby="toc-title" className="measure border-l-2 border-accent pl-4">
      <h2 id="toc-title" className="section-label">In this entry</h2>
      <ol className="mt-2.5 space-y-1.5 text-[14px] leading-6">
        {entries.map((entry) => (
          <li key={entry.id}>
            <a href={`#${entry.id}`}>{entry.text}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
