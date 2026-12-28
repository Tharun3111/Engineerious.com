import { ImageResponse } from "next/og";

import { SITE_NAME } from "@/lib/site";
import type { StoryTopic } from "@/lib/story-topics";

export const SHARE_CARD_SIZE = { width: 1200, height: 630 };

/** The light theme's topics in `app/globals.css`. A picture cannot read the stylesheet, so a test compares the two. */
export const TOPIC_COLOURS: Record<StoryTopic, string> = {
  models: "#1d4ed8", agents: "#7e22ce", tools: "#0f766e", research: "#c2410c", business: "#3f6212",
  policy: "#be123c", security: "#854d0e", hardware: "#475569",
};
export const CARD = { ink: "#0f172a", muted: "#475569", accent: "#4f46e5", header: "#111827" };
const LONG = 72;
const MAX_TITLE = 170;

type ShareCard = { badge: string; kicker: string; title: string; foot: string; topic?: StoryTopic };

/** The picture shown when a page is shared: a white card, marked in its topic's colour. */
export function shareCard({ badge, kicker, title, foot, topic }: ShareCard): ImageResponse {
  const shown = title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE).replace(/\s+\S*$/, "")}…` : title;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffffff", color: CARD.ink }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 112, padding: "0 64px", background: CARD.header, color: "#ffffff" }}>
          <div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>{SITE_NAME}</div>
          <div style={{ display: "flex", fontSize: 26 }}>{badge}</div>
        </div>
        <div style={{ display: "flex", height: 10, background: topic ? TOPIC_COLOURS[topic] : CARD.accent }} />
        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "space-between", padding: "44px 64px 52px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 28, color: CARD.muted }}>{kicker}</div>
            <div style={{ display: "flex", marginTop: 20, fontSize: shown.length > LONG ? 54 : 76, fontWeight: 700, lineHeight: 1.08, letterSpacing: "-0.035em" }}>
              {shown}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 24 }}>
            <div style={{ display: "flex" }}>{foot}</div>
            <div style={{ display: "flex", fontWeight: 700 }}>engineerious.com</div>
          </div>
        </div>
      </div>
    ),
    // The default is a year, which would outlast a page that is corrected or taken down.
    { ...SHARE_CARD_SIZE, headers: { "cache-control": "public, max-age=0, s-maxage=3600" } },
  );
}
