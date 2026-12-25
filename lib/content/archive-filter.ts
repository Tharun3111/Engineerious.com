import type { BlogPost } from "@/lib/content/blog";

/** What the /blog archive needs per row. Bodies never leave the server. */
export type ArchiveRow = Pick<
  BlogPost,
  "slug" | "title" | "dek" | "pillar" | "format" | "origin" | "readingMinutes" | "date" | "draft" | "tags"
>;

export function toArchiveRow(post: BlogPost): ArchiveRow {
  const { slug, title, dek, pillar, format, origin, readingMinutes, date, draft, tags } = post;
  return { slug, title, dek, pillar, format, origin, readingMinutes, date, draft, tags };
}

export type ArchiveQuery = {
  q: string;
  pillar: string;
  format: string;
  year: string;
};

export const EMPTY_QUERY: ArchiveQuery = { q: "", pillar: "", format: "", year: "" };

export function archiveYears(rows: ArchiveRow[]): number[] {
  return [...new Set(rows.map((row) => new Date(row.date).getUTCFullYear()))].sort((a, b) => b - a);
}

/** Every term must appear in the title, dek, or a tag. Empty fields match all. */
export function filterArchive(rows: ArchiveRow[], query: ArchiveQuery): ArchiveRow[] {
  const terms = query.q.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (query.pillar && row.pillar !== query.pillar) return false;
    if (query.format && row.format !== query.format) return false;
    if (query.year && String(new Date(row.date).getUTCFullYear()) !== query.year) return false;
    if (terms.length === 0) return true;
    const haystack = [row.title, row.dek, ...row.tags].join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export const ARCHIVE_PAGE_SIZE = 20;

/** One page of rows. Out-of-range pages clamp, so a shrinking result set never shows a blank page. */
export function paginate<T>(rows: T[], page: number, size = ARCHIVE_PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { page: current, pages, rows: rows.slice((current - 1) * size, current * size) };
}
