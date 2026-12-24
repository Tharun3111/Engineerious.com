import { isValidElement, type ReactNode } from "react";

/**
 * On-page table of contents for a post. The TOC is built from the raw MDX body
 * and the anchors are assigned by the MDX `h2` override (app/blog/[slug]) — the
 * two only line up because both go through `headingId` below.
 */

export type TocEntry = { id: string; text: string };

/** Fewer entries than this and a TOC is noise above a short post. */
export const TOC_MIN_ENTRIES = 3;

export function headingId(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Plain text of rendered heading children: strings, numbers, nested elements. */
export function headingText(children: ReactNode): string {
  if (children == null || typeof children === "boolean") return "";
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(headingText).join("");
  if (isValidElement<{ children?: ReactNode }>(children)) return headingText(children.props.children);
  return "";
}

/** Markdown inline syntax off a heading line, leaving the text MDX would render. */
function stripInline(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/<[^>]+>/g, "")
    .trim();
}

export function extractToc(body: string): TocEntry[] {
  const entries: TocEntry[] = [];
  const seen = new Set<string>();
  let fenced = false;

  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const match = line.match(/^##\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const text = stripInline(match[1]);
    const id = headingId(text);
    // A repeated heading gets the same id from the renderer; link the first only.
    if (!id || seen.has(id)) continue;
    seen.add(id);
    entries.push({ id, text });
  }
  return entries;
}
