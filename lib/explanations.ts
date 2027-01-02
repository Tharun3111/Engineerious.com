import type { StoryExplanationContent } from "@/db/schema";
import type { CoverageView, StoryView } from "@/lib/stories";

/** The admin switch for AI text that publishes without review. */
export const EXPLANATIONS_SETTING = "explanations";

export type ExplanationView = Omit<StoryExplanationContent, "sourceIds"> & {
  /** The reports the text was written from. */
  sources: CoverageView[];
  updatedAt: string;
};

/** Null once any report it relied on has left the story: its claims may have gone with it. */
export function toExplanationView(content: StoryExplanationContent, updatedAt: string, story: StoryView): ExplanationView | null {
  const { sourceIds, ...text } = content;
  const sources = sourceIds.flatMap((id) => story.coverage.find((report) => report.id === id) ?? []);
  return sources.length === sourceIds.length ? { ...text, sources, updatedAt } : null;
}

/** Readers the site writes for, in the order they are shown. */
export const AUDIENCES = [
  { key: "everyone", label: "In plain words" },
  { key: "engineers", label: "For engineers" },
  { key: "leaders", label: "For leaders" },
] as const satisfies readonly { key: keyof StoryExplanationContent; label: string }[];

/** An edition with fewer explained stories than this is a list of links, too thin for search engines. */
export const MIN_EXPLAINED = 3;

export const REPORT_REASONS = {
  wrong: "Something here is wrong",
  misleading: "It misleads or leaves out something important",
  grouping: "These reports are not about the same story",
  rights: "It harms someone or breaks their rights",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
