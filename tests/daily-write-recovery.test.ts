import { describe, expect, it } from "vitest";

import { selectDailyWriteRecovery } from "@/lib/daily-write-recovery";

describe("Daily WRITE checkpoint recovery", () => {
  it("generates a structured draft only when no checkpoint exists", () => {
    expect(selectDailyWriteRecovery({ blogPostSlug: null, dailyDraft: null })).toBe(
      "generate_structured",
    );
  });

  it("reuses the structured checkpoint without paying for WRITE again", () => {
    expect(
      selectDailyWriteRecovery({
        blogPostSlug: null,
        dailyDraft: { date: "2026-08-25", title: "Today", stories: [] },
      }),
    ).toBe("resume_structured");
  });

  it("keeps legacy post recovery available", () => {
    expect(
      selectDailyWriteRecovery({ blogPostSlug: "2026-08-25-legacy", dailyDraft: null }),
    ).toBe("resume_legacy");
  });

  it("fails loudly when both checkpoint formats are present", () => {
    expect(() =>
      selectDailyWriteRecovery({
        blogPostSlug: "2026-08-25-legacy",
        dailyDraft: { date: "2026-08-25", title: "Today", stories: [] },
      }),
    ).toThrow(/both a legacy blog post and a structured Daily draft/);
  });
});
