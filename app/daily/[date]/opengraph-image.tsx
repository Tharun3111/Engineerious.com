import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";

import { dailyDateSchema } from "@/lib/daily-brief";
import { describeIssue, getIssue } from "@/lib/daily-issues";
import { SITE_NAME } from "@/lib/site";

export const runtime = "nodejs";
export const alt = "Engineerious Daily: AI news for one day";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!dailyDateSchema.safeParse(date).success) notFound();

  const { issue, error } = await getIssue(date);
  if (!issue && error) throw new Error("The requested Daily image could not be generated safely.");
  if (!issue) notFound();

  const summary = describeIssue(issue);
  const image =
    summary.kind === "reviewed"
      ? { badge: "HUMAN APPROVED", kicker: "REVIEWED DAILY BRIEF", title: summary.title, foot: "Source-linked · Reviewed snapshot · Editor’s take" }
      : { badge: "AUTOMATIC EDITION", kicker: "AI NEWS", title: summary.headlines[0], foot: "Every story links to its sources" };
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "68px 72px",
          background: "#f7f8fa",
          color: "#0f1729",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700 }}>Engineerious</div>
          <div
            style={{
              display: "flex",
              padding: "10px 14px",
              border: "1px solid #cfd5df",
              borderRadius: 6,
              color: "#083e9e",
              fontSize: 18,
              letterSpacing: "0.06em",
            }}
          >
            {image.badge}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            borderLeft: "8px solid #0b57d0",
            paddingLeft: 34,
          }}
        >
          <div style={{ display: "flex", color: "#4a5468", fontSize: 20, letterSpacing: "0.08em" }}>
            {image.kicker} / {date}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 22,
              maxWidth: 990,
              fontSize: image.title.length > 72 ? 43 : 52,
              fontWeight: 700,
              lineHeight: 1.18,
              letterSpacing: "-0.035em",
            }}
          >
            {image.title}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            color: "#4a5468",
            fontSize: 19,
          }}
        >
          <div style={{ display: "flex" }}>{image.foot}</div>
          <div style={{ display: "flex", color: "#0b57d0", fontWeight: 700 }}>{SITE_NAME}</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
