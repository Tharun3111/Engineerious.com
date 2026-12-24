import React from "react";
import { describe, expect, it } from "vitest";

import { archiveYears, EMPTY_QUERY, filterArchive, type ArchiveRow } from "@/lib/content/archive-filter";
import { featuredPosts, relatedPosts } from "@/lib/content/related";
import { extractToc, headingId, headingText } from "@/lib/content/toc";

describe("table of contents", () => {
  it("builds ids the renderer will produce from the same heading", () => {
    const body = "Intro\n\n## What **broke** first\n\ntext\n\n## Fix: `retry` with [backoff](https://x.dev)\n";
    const toc = extractToc(body);
    expect(toc).toEqual([
      { id: "what-broke-first", text: "What broke first" },
      { id: "fix-retry-with-backoff", text: "Fix: retry with backoff" },
    ]);
    const rendered = ["What ", React.createElement("strong", null, "broke"), " first"];
    expect(headingId(headingText(rendered))).toBe(toc[0].id);
  });

  it("ignores headings in code fences, h3s, duplicates, and empty ids", () => {
    const body = "```md\n## not a heading\n```\n### Sub\n## Same\n## Same\n## !!!\n";
    expect(extractToc(body)).toEqual([{ id: "same", text: "Same" }]);
  });

  it("reads plain text from mixed children", () => {
    expect(headingText([1, " ", null, false, "a"])).toBe("1 a");
    expect(headingText({} as never)).toBe("");
  });
});

const post = (slug: string, o: Partial<{ pillar: string; tags: string[]; featured: boolean; date: string }> = {}) => ({
  slug,
  pillar: o.pillar ?? "mcp",
  tags: o.tags ?? [],
  featured: o.featured ?? false,
  date: new Date(o.date ?? "2026-12-01"),
});

describe("related posts", () => {
  it("ranks pillar, then shared tags, then picks, then recency, and excludes itself", () => {
    const current = post("me", { pillar: "mcp", tags: ["auth"] });
    const all = [
      current,
      post("other-pillar-new", { pillar: "rag-mlops", date: "2026-12-20" }),
      post("same-pillar", { pillar: "mcp" }),
      post("same-pillar-tag", { pillar: "mcp", tags: ["auth"] }),
      post("pick-other-pillar", { pillar: "rag-mlops", featured: true }),
    ];
    expect(relatedPosts(current, all).map((p) => p.slug)).toEqual([
      "same-pillar-tag",
      "same-pillar",
      "pick-other-pillar",
    ]);
  });

  it("lists editorial picks newest first", () => {
    const all = [post("a", { featured: true, date: "2026-01-01" }), post("b"), post("c", { featured: true, date: "2026-06-01" })];
    expect(featuredPosts(all).map((p) => p.slug)).toEqual(["c", "a"]);
  });
});

const row = (slug: string, o: Partial<ArchiveRow> = {}): ArchiveRow => ({
  slug,
  title: o.title ?? slug,
  dek: o.dek ?? "",
  pillar: o.pillar ?? "mcp",
  format: o.format ?? "article",
  origin: "human",
  readingMinutes: 5,
  date: o.date ?? new Date("2026-05-01"),
  draft: false,
  tags: o.tags ?? [],
});

describe("archive filter", () => {
  const rows = [
    row("mcp-auth", { title: "MCP auth scoping", tags: ["gateway"] }),
    row("rag-fresh", { title: "Index freshness", pillar: "rag-mlops", format: "field_note", date: new Date("2025-03-01") }),
    row("judge", { title: "Judge calibration", dek: "agreement with human labels", pillar: "eval-first" }),
  ];

  it("matches every term across title, dek and tags, case-insensitively", () => {
    expect(filterArchive(rows, { ...EMPTY_QUERY, q: "MCP gateway" }).map((r) => r.slug)).toEqual(["mcp-auth"]);
    expect(filterArchive(rows, { ...EMPTY_QUERY, q: "HUMAN labels" }).map((r) => r.slug)).toEqual(["judge"]);
    expect(filterArchive(rows, { ...EMPTY_QUERY, q: "nothing" })).toEqual([]);
  });

  it("filters by pillar, format and year, and returns all for an empty query", () => {
    expect(filterArchive(rows, EMPTY_QUERY)).toHaveLength(3);
    expect(filterArchive(rows, { ...EMPTY_QUERY, pillar: "eval-first" }).map((r) => r.slug)).toEqual(["judge"]);
    expect(filterArchive(rows, { ...EMPTY_QUERY, format: "field_note" }).map((r) => r.slug)).toEqual(["rag-fresh"]);
    expect(filterArchive(rows, { ...EMPTY_QUERY, year: "2025" }).map((r) => r.slug)).toEqual(["rag-fresh"]);
  });

  it("lists distinct years newest first", () => {
    expect(archiveYears(rows)).toEqual([2026, 2025]);
  });
});
