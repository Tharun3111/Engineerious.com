import type { DiagramSpec } from "@/db/schema";
import { complete, PRAGMATIC_PRACTITIONER } from "@/lib/llm";
import {
  collectDailySourceUrls,
  createDailyStoryId,
  generatedDailyBriefSchema,
  parseGeneratedDailyBrief,
  type GeneratedDailyBrief,
} from "@/lib/daily-brief";
import { assertNoFabricatedExperience } from "@/lib/content/frontmatter";
import type { PillarSlug } from "@/lib/pillars";
import type { Finding } from "@/lib/research";
import type { StockQuote } from "@/lib/stocks";
import { env } from "@/lib/env";
import { assertUrlsAllowed } from "@/lib/editorial-safety";

/**
 * Shape of a post drafted before the structured Daily Brief existed. Nothing writes
 * it any more; it is read so an old checkpoint can still finish REVIEW.
 */
export type WriteOutput = {
  title: string;
  dek: string;
  body: string;
  tldr: string;
  keyFacts: string[];
  relevantTickers: string[];
  diagram?: DiagramSpec;
  tags: string[];
  pillarSlug: PillarSlug | null;
  emailHighlights: { title: string; oneLiner: string; url: string }[];
};

function formatFindings(findings: Finding[]): string {
  return findings
    .map(
      (f, i) =>
        `${i + 1}. [${f.category}/${f.novelty}] ${f.title}\n   ${f.summary}\n   Sources: ${f.sourceUrls.join(", ")}`,
    )
    .join("\n\n");
}

const DAILY_BRIEF_SYSTEM = `${PRAGMATIC_PRACTITIONER}

You are the machine-authored WRITE stage for Engineerious Daily. Turn the supplied, already
ranked research findings into a concise structured intelligence sheet. This is not a blog post
and it is not an email.

Rules, no exceptions:
- Every factual statement must trace directly to a supplied finding. Do not add remembered facts,
  model specifications, dates, prices, benchmarks, mechanisms, or context.
- Every sourceUrls value must be copied verbatim from a supplied finding. Never create, rewrite,
  normalize, or shorten a URL.
- Select 1-10 genuinely important stories. Merge overlapping findings rather than repeating them.
- Keep whatHappened factual, whyItMatters analytical but grounded, and forEngineers concrete. Do
  not claim the editor tested, used, built, recommends, prefers, or believes anything.
- Optional learning/model/tool/paper modules may appear only when the findings contain enough
  evidence to fill every included factual field. In modelToKnow, use null for unknown modelSize,
  contextWindow, or license; do not guess them.
- myTake MUST be the empty string. It is a human-only field that the editor writes and explicitly
  confirms in the admin review flow. Never draft an opinion on their behalf.
- Return ONLY JSON matching this shape, with no markdown fences:
{"schemaVersion":1,"date":string,"title":string,"summary":string,"stories":[{"id":string,"category":"models"|"agents"|"research"|"open_source"|"frameworks"|"infrastructure"|"business"|"developer_tools","sourceLabel":string,"headline":string,"whatHappened":string,"whyItMatters":string,"forEngineers":string,"sourceUrls":string[]}],"oneThingToLearn":{"title":string,"explanation":string,"sourceUrls":string[]}|null,"modelToKnow":{"name":string,"whatItDoes":string,"modelSize":string|null,"contextWindow":string|null,"license":string|null,"whyInteresting":string,"sourceUrls":string[]}|null,"toolOfTheDay":{"name":string,"whatItIs":string,"whenToUse":string,"sourceUrls":string[]}|null,"paperWorthKnowing":{"title":string,"takeaway":string,"sourceUrls":string[]}|null,"myTake":""}`;

/**
 * Produces the private, structured Daily checkpoint. Machine output is never
 * allowed to populate `myTake`; it is overwritten before validation even if the
 * model ignores the instruction. Story IDs are also replaced deterministically so
 * editing/reordering does not depend on model-generated identifiers.
 */
export async function writeDailyBrief(input: {
  findings: Finding[];
  stockQuotes: StockQuote[];
  date: string;
}): Promise<GeneratedDailyBrief> {
  const prompt = `=== TODAY'S RESEARCH FINDINGS (${input.date}) ===
${formatFindings(input.findings)}

Stock quotes are intentionally excluded from the source material: they have no source URL in this
stage and must not become claims in the Daily brief.

Build the structured Daily brief now.`;

  const raw = await complete({
    system: DAILY_BRIEF_SYSTEM,
    prompt,
    maxTokens: 8000,
    model: env.llmModelPremium,
  });
  const jsonText = raw.trim().replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    throw new Error(
      `Daily WRITE stage returned invalid JSON: ${(error as Error).message}\n---\n${raw.slice(0, 500)}`,
    );
  }

  // Normalize IDs before the schema's uniqueness refinement. Two otherwise valid
  // stories may arrive with the same disposable model-supplied ID; identity belongs
  // to deterministic code, not the model. Invalid story fields are left untouched
  // so the real schema still reports them precisely below.
  let forcedHumanBoundary: unknown = parsed;
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const record = parsed as Record<string, unknown>;
    const stories = Array.isArray(record.stories)
      ? record.stories.map((candidate) => {
          if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return candidate;
          const story = candidate as Record<string, unknown>;
          const sourceUrls = story.sourceUrls;
          if (
            typeof story.headline !== "string" ||
            !Array.isArray(sourceUrls) ||
            !sourceUrls.every((url): url is string => typeof url === "string")
          ) {
            return candidate;
          }
          return {
            ...story,
            id: createDailyStoryId({
              date: input.date,
              headline: story.headline,
              sourceUrls,
            }),
          };
        })
      : record.stories;
    forcedHumanBoundary = { ...record, schemaVersion: 1, date: input.date, stories, myTake: "" };
  }

  const result = generatedDailyBriefSchema.safeParse(forcedHumanBoundary);
  if (!result.success) {
    throw new Error(
      `Daily WRITE stage output failed schema validation: ${JSON.stringify(result.error.issues)}`,
    );
  }

  const normalized = parseGeneratedDailyBrief(result.data);

  assertUrlsAllowed(
    collectDailySourceUrls(normalized),
    input.findings.flatMap((finding) => finding.sourceUrls),
    "Daily WRITE sources",
  );
  assertNoFabricatedExperience(
    { title: normalized.title, dek: normalized.summary, origin: "ai_generated" },
    JSON.stringify({ ...normalized, myTake: "" }),
    `Daily WRITE output for ${input.date}`,
  );

  return normalized;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Deterministic, table-based email HTML (email clients need this, not flexbox/grid).
 * Includes the required Resend unsubscribe merge tag — see lib/resend.ts.
 */
export function renderDigestEmail(input: {
  date: string;
  title: string;
  dek: string;
  postUrl: string;
  highlights: WriteOutput["emailHighlights"];
  stockQuotes: StockQuote[];
}): string {
  const notableStocks = input.stockQuotes
    .flatMap((q) =>
      q.percentChange !== null && Math.abs(q.percentChange) >= 2
        ? [{ ticker: q.ticker, headline: q.headline, change: q.percentChange }]
        : [],
    )
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 8);

  const highlightRows = input.highlights
    .map(
      (h) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e5e5e5;">
        <a href="${escapeHtml(h.url)}" style="color:#b3261e;text-decoration:none;font-weight:600;">${escapeHtml(h.title)}</a>
        <div style="color:#555;font-size:14px;margin-top:4px;">${escapeHtml(h.oneLiner)}</div>
      </td></tr>`,
    )
    .join("");

  const stockRows = notableStocks
    .map((q) => {
      const up = q.change >= 0;
      return `<tr>
        <td style="padding:4px 8px;font-family:monospace;">${escapeHtml(q.ticker)}</td>
        <td style="padding:4px 8px;font-family:monospace;color:${up ? "#1a7f37" : "#c92a2a"};">${up ? "+" : ""}${q.change.toFixed(1)}%</td>
        <td style="padding:4px 8px;color:#555;font-size:13px;">${q.headline ? escapeHtml(q.headline) : ""}</td>
      </tr>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f5f5f3;font-family:-apple-system,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;">
  <tr><td style="padding:28px 28px 8px;">
    <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#b3261e;font-weight:700;">Engineerious Daily — ${escapeHtml(input.date)}</div>
    <h1 style="font-size:22px;line-height:1.3;margin:8px 0 4px;color:#17171a;">${escapeHtml(input.title)}</h1>
    <p style="color:#555;font-size:15px;line-height:1.5;margin:0 0 20px;">${escapeHtml(input.dek)}</p>
  </td></tr>
  <tr><td style="padding:0 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${highlightRows}</table>
  </td></tr>
  ${
    notableStocks.length > 0
      ? `<tr><td style="padding:20px 28px 8px;">
    <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#888;font-weight:700;margin-bottom:8px;">Notable moves</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${stockRows}</table>
  </td></tr>`
      : ""
  }
  <tr><td style="padding:24px 28px;">
    <a href="${escapeHtml(input.postUrl)}" style="display:inline-block;background:#17171a;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:6px;font-weight:600;font-size:14px;">Read the full post →</a>
  </td></tr>
  <tr><td style="padding:16px 28px 28px;border-top:1px solid #eee;">
    <p style="color:#999;font-size:12px;line-height:1.6;margin:0;">
      Engineerious · ${escapeHtml(env.siteUrl.replace(/^https?:\/\//, ""))}<br/>
      <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#999;">Unsubscribe</a>
    </p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}
