import matter from "gray-matter";
import { describe, expect, it } from "vitest";

import { checkPost, isPillarSlug, scaffoldPost, shipPost, slugify } from "@/lib/content/post-workflow";

const NOW = new Date("2026-12-13T10:00:00.000Z");

function filled(overrides: Record<string, unknown> = {}, body?: string): string {
  const prose =
    body ??
    `The retriever returned **38% stale chunks** after the reindex. ` +
      "word ".repeat(620) +
      `The fix cut p95 to **210 ms**.`;
  return matter.stringify(prose, {
    title: "Stale chunks after reindex",
    dek: "Index freshness broke retrieval before generation did.",
    pillar: "rag-mlops",
    date: "2026-12-13",
    teaches: ["How to detect stale chunks"],
    draft: true,
    format: "article",
    origin: "human",
    sourceStatus: "primary",
    testedStatus: "tested_once",
    authenticityStatus: "pending",
    ...overrides,
  });
}

describe("slugify", () => {
  it("lowercases, strips accents and punctuation", () => {
    expect(slugify("MCP: Café auth — in Prod!")).toBe("mcp-cafe-auth-in-prod");
  });
  it("caps length without a trailing dash", () => {
    const slug = slugify(`${"a".repeat(79)} b`);
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("-")).toBe(false);
  });
  it("rejects titles with no slug characters", () => {
    expect(() => slugify("!!!")).toThrow("Cannot derive a slug");
  });
});

describe("isPillarSlug", () => {
  it("accepts known pillars only", () => {
    expect(isPillarSlug("mcp")).toBe(true);
    expect(isPillarSlug("crypto")).toBe(false);
  });
});

describe("scaffoldPost", () => {
  it.each(["article", "field_note", "model_note"] as const)(
    "creates a valid human draft for %s that is blocked until written",
    (format) => {
      const raw = scaffoldPost({ title: "A finding", pillar: "mcp", format, date: NOW });
      const { data } = matter(raw);
      expect(data).toMatchObject({ draft: true, origin: "human", authenticityStatus: "pending", format });
      const result = checkPost(raw, "x.mdx");
      expect(result.errors).toEqual(["dek is still the TODO placeholder."]);
      expect(result.warnings).toContain("template comments still present.");
    },
  );
  it("uses a supplied dek", () => {
    const raw = scaffoldPost({ title: "T", pillar: "mcp", format: "article", date: NOW, dek: "Real dek." });
    expect(matter(raw).data.dek).toBe("Real dek.");
  });
});

describe("checkPost", () => {
  it("passes a filled post cleanly", () => {
    const result = checkPost(filled(), "ok.mdx");
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.bolds).toBe(2);
  });

  it("reports schema errors", () => {
    const result = checkPost(filled({ format: "listicle" }), "bad.mdx");
    expect(result.errors[0]).toContain("Invalid frontmatter in bad.mdx");
  });

  it("blocks fabricated first-person work in ai_generated drafts", () => {
    const result = checkPost(filled({ origin: "ai_generated" }, "I built the thing. **a** **b**"), "f.mdx");
    expect(result.errors.some((e) => e.includes("claims first-hand work"))).toBe(true);
  });

  it("warns on thin posts, empty teaches, bold count, and banned phrasing", () => {
    const result = checkPost(filled({ teaches: [] }, "Perhaps we should leverage this."), "w.mdx");
    expect(result.warnings).toEqual([
      "5 words — under the 600-word floor for article.",
      "teaches is empty — readers skim it to decide to stay.",
      "0 bolded phrases — voice guide wants 2-4.",
      "banned phrasing: perhaps, leverage.",
    ]);
  });

  it("counts zero words for an empty body and ignores code blocks", () => {
    expect(checkPost(filled({}, ""), "e.mdx").words).toBe(0);
    expect(checkPost(filled({}, "```\n**x** **y** **z**\n```"), "c.mdx").bolds).toBe(0);
  });
});

describe("shipPost", () => {
  it("marks a clean post verified with a named reviewer", () => {
    const shipped = matter(shipPost(filled(), "ok.mdx", "  Tharun  ", NOW));
    expect(shipped.data).toMatchObject({
      draft: false,
      authenticityStatus: "verified",
      reviewedBy: "Tharun",
    });
    expect(new Date(shipped.data.reviewedAt).toISOString()).toBe(NOW.toISOString());
  });

  it("requires a reviewer name", () => {
    expect(() => shipPost(filled(), "ok.mdx", "  ", NOW)).toThrow("named human reviewer");
  });

  it("refuses posts with errors", () => {
    const raw = scaffoldPost({ title: "T", pillar: "mcp", format: "article", date: NOW });
    expect(() => shipPost(raw, "t.mdx", "Tharun", NOW)).toThrow("t.mdx cannot ship");
  });
});

describe("scaffoldPost date", () => {
  it("uses the local calendar day", () => {
    const local = new Date(2026, 11, 13, 23, 30);
    expect(matter(scaffoldPost({ title: "T", pillar: "mcp", format: "article", date: local })).data.date)
      .toBe("2026-12-13");
  });
});
